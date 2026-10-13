/**
 * Tests for `@xlaunch/durable`: journal recovery (torn tails), exactly-once
 * admission semantics (dedupe, persistence), budget ceiling enforcement,
 * and the W4 acceptance property — a SIGKILLed writer leaves every
 * acknowledged admission durable and nothing admitted twice.
 * @module @xlaunch/durable/tests
 */
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BudgetLedger } from '../src/budget.js'
import { ExactlyOnceLog } from '../src/exactly-once.js'

const testsDir = dirname(fileURLToPath(import.meta.url))
const worktreeRoot = join(testsDir, '..', '..', '..')

function freshDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** Spawns the chaos child; listeners attach before any kill window. */
function spawnChaosChild(dir: string, ackDir: string, count: number): { child: ReturnType<typeof spawn>; done: Promise<void> } {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', join(testsDir, 'chaos-child.mts'), dir, ackDir, String(count)],
    { cwd: worktreeRoot, stdio: 'ignore' },
  )
  const done = new Promise<void>((resolve, reject) => {
    child.on('exit', () => resolve())
    child.on('error', reject)
  })
  return { child, done }
}

/** Resolves once the child has durably acknowledged at least one admission. */
async function waitFirstAck(ackDir: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (readdirSync(ackDir).some(f => f !== 'done' && /^\d+$/.test(f))) {
      return true
    }
    await sleep(20)
  }
  return false
}

describe('exactly-once admission', () => {
  it('admits a key exactly once in-process', () => {
    const dir = freshDir('durable-admit-')
    const log = ExactlyOnceLog.open(dir)
    expect(log.admit('turn-1')).toBe(true)
    expect(log.admit('turn-1')).toBe(false)
    expect(log.admit('turn-2')).toBe(true)
    expect([...log.keys()].sort()).toEqual(['turn-1', 'turn-2'])
    log.close()
  })

  it('rejects invalid keys instead of failing later', () => {
    const dir = freshDir('durable-invalid-')
    const log = ExactlyOnceLog.open(dir)
    expect(() => log.admit('')).toThrow(TypeError)
    expect(() => log.admit('x'.repeat(513))).toThrow(TypeError)
    log.close()
  })

  it('survives a torn tail: committed entries stay, the tail goes', () => {
    const dir = freshDir('durable-torn-')
    const log = ExactlyOnceLog.open(dir)
    log.admit('a')
    log.admit('b')
    log.admit('c')
    log.close()
    appendFileSync(join(dir, 'journal.log'), '{"seq":4,"e":["admit","d"')
    const reopened = ExactlyOnceLog.open(dir)
    expect(reopened.admit('a')).toBe(false)
    expect(reopened.admit('b')).toBe(false)
    expect(reopened.admit('c')).toBe(false)
    expect(reopened.keys().length).toBe(3)
    expect(reopened.admit('d')).toBe(true)
    reopened.close()
    const again = ExactlyOnceLog.open(dir)
    expect(again.admit('d')).toBe(false)
    expect(again.keys().length).toBe(4)
    again.close()
  })

  it('keeps every acknowledged admission across a SIGKILL and admits nothing twice', async () => {
    const COUNT = 600
    let ackedAndDurable = 0
    const everFirst = new Set<string>()
    // Up to three rounds: a round only counts if the child got far enough
    // to acknowledge at least one admission before the kill. The kill is
    // event-driven — it lands right after the first durable ack, whenever
    // the child's boot finishes.
    for (let attempt = 1; attempt <= 3 && ackedAndDurable === 0; attempt += 1) {
      const dir = freshDir('durable-chaos-')
      const ackDir = join(dir, 'ack')
      mkdirSync(ackDir)
      const { child, done } = spawnChaosChild(dir, ackDir, COUNT)
      const sawAck = await waitFirstAck(ackDir, 20_000)
      if (sawAck) {
        await sleep(30)
      }
      child.kill('SIGKILL')
      await done
      const log = ExactlyOnceLog.open(dir)
      for (let i = 0; i < COUNT; i += 1) {
        const first = log.admit(`chaos-${i}`)
        const acted = existsSync(join(ackDir, String(i)))
        if (acted) {
          // The child acted on this admission before the kill: it must
          // have been durable, and it must never admit again.
          expect(first).toBe(false)
          ackedAndDurable += 1
        }
        // A key admitted durably but unacked is the kill window between
        // journal and ack file — correct exactly-once behavior: the
        // journal is the decision record, so it must NOT re-admit.
        if (first) {
          expect(everFirst.has(`chaos-${i}`)).toBe(false)
          everFirst.add(`chaos-${i}`)
          expect(log.admit(`chaos-${i}`)).toBe(false)
        }
      }
      // Every acked key is journaled (per-key assert above); the journal
      // may additionally hold kill-window keys that were durable but whose
      // ack write never ran — so the journal holds somewhere between the
      // acked count and the full key space.
      expect(log.keys().length).toBeGreaterThanOrEqual(ackedAndDurable)
      expect(log.keys().length).toBeLessThanOrEqual(COUNT)
      log.close()
    }
    expect(ackedAndDurable).toBeGreaterThan(0)
  }, 90_000)

  it('never loses a committed journal across garbage bytes mid-file', () => {
    const dir = freshDir('durable-garbage-')
    const log = ExactlyOnceLog.open(dir)
    log.admit('keep-1')
    log.admit('keep-2')
    log.close()
    const journalPath = join(dir, 'journal.log')
    const committed = readFileSync(journalPath, 'utf8')
    writeFileSync(journalPath, committed + '\0\0garbage\n')
    const reopened = ExactlyOnceLog.open(dir)
    expect(reopened.keys()).toEqual(['keep-1', 'keep-2'])
    expect(reopened.admit('keep-3')).toBe(true)
    reopened.close()
  })
})

describe('budget ledger', () => {
  it('enforces a hard ceiling and never mutates on rejection', () => {
    const dir = freshDir('durable-budget-')
    const ledger = BudgetLedger.open(dir, 10)
    expect(ledger.spend(6, 'first')).toEqual({ ok: true, spent: 6, remaining: 4 })
    expect(ledger.spend(5, 'over').ok).toBe(false)
    expect(ledger.spent()).toBe(6)
    expect(ledger.spend(4, 'to the line')).toEqual({ ok: true, spent: 10, remaining: 0 })
    expect(ledger.spend(1).ok).toBe(false)
    expect(ledger.remaining()).toBe(0)
    expect(ledger.entries()).toBe(2)
    ledger.close()
  })

  it('restores spent state from the journal across restarts', () => {
    const dir = freshDir('durable-budget-reopen-')
    const first = BudgetLedger.open(dir, 20)
    first.spend(7)
    first.spend(8)
    first.close()
    const second = BudgetLedger.open(dir, 20)
    expect(second.spent()).toBe(15)
    expect(second.remaining()).toBe(5)
    expect(second.spend(6).ok).toBe(false)
    expect(second.spend(5).ok).toBe(true)
    second.close()
  })

  it('rejects bad ceilings and bad amounts up front', () => {
    const dir = freshDir('durable-budget-bad-')
    expect(() => BudgetLedger.open(dir, 0)).toThrow(TypeError)
    expect(() => BudgetLedger.open(dir, Number.POSITIVE_INFINITY)).toThrow(TypeError)
    const ledger = BudgetLedger.open(dir, 5)
    expect(() => ledger.spend(-1)).toThrow(TypeError)
    expect(() => ledger.spend(Number.NaN)).toThrow(TypeError)
    ledger.close()
  })
})
