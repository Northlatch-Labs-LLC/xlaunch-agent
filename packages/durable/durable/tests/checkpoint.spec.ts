/**
 * Tests for the step checkpointer: replay without execution, re-execution
 * of interrupted steps, outcome serialization guards, and the kill-9/
 * resume demo — no lost steps, no double side effects.
 * @module @xlaunch/durable/tests
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Checkpointer } from '../src/checkpoint.js'
import { ExactlyOnceLog } from '../src/exactly-once.js'
import { freshDir, sleep, spawnChild, waitFirstAck } from './helpers.js'

describe('checkpointer', () => {
  it('replays a completed step without executing again', () => {
    const dir = freshDir('durable-ckpt-')
    const ckpt = Checkpointer.open(dir)
    let executions = 0
    const first = ckpt.runOnce('step-1', () => {
      executions += 1
      return { v: 42 }
    })
    const second = ckpt.runOnce('step-1', () => {
      executions += 1
      return { v: -1 }
    })
    expect(first).toEqual({ value: { v: 42 }, replayed: false })
    expect(second).toEqual({ value: { v: 42 }, replayed: true })
    expect(executions).toBe(1)
    ckpt.close()
  })

  it('re-executes a step that threw mid-flight and records only the success', () => {
    const dir = freshDir('durable-ckpt-throw-')
    const ckpt = Checkpointer.open(dir)
    let attempts = 0
    expect(() => ckpt.runOnce('s', () => {
      attempts += 1
      throw new Error('boom')
    })).toThrow('boom')
    expect(ckpt.state('s')).toBe('begun')
    const result = ckpt.runOnce('s', () => {
      attempts += 1
      return 5
    })
    expect(attempts).toBe(2)
    expect(result).toEqual({ value: 5, replayed: false })
    ckpt.close()
    const reopened = Checkpointer.open(dir)
    expect(reopened.completedOutcome<number>('s')).toBe(5)
    reopened.close()
  })

  it('rejects non-serializable outcomes before anything is recorded', () => {
    const dir = freshDir('durable-ckpt-bad-')
    const ckpt = Checkpointer.open(dir)
    expect(() => ckpt.runOnce('bad', () => undefined as unknown as number)).toThrow(TypeError)
    expect(() => ckpt.runOnce('bad2', () => (() => 1) as unknown as number)).toThrow(TypeError)
    expect(ckpt.state('bad')).toBe('begun')
    expect(ckpt.state('bad2')).toBe('begun')
    ckpt.close()
  })

  it('kill-9/resume demo: no lost steps, no double side effects', async () => {
    const COUNT = 200
    let replayed = 0
    // Up to three rounds until the child was killed AFTER completing at
    // least one step, so the demo always demonstrates replay.
    for (let attempt = 1; attempt <= 3 && replayed === 0; attempt += 1) {
      const dir = freshDir('durable-ckpt-chaos-')
      const sideDir = join(dir, 'side')
      const ackDir = join(dir, 'ack')
      mkdirSync(ackDir)
      const { child, done } = spawnChild('ckpt-child.mts', [dir, sideDir, ackDir, String(COUNT)])
      const sawAck = await waitFirstAck(ackDir, 20_000)
      if (sawAck) {
        await sleep(30)
      }
      child.kill('SIGKILL')
      await done

      // Resume the same loop in-process after the kill.
      const ckpt = Checkpointer.open(dir)
      const side = ExactlyOnceLog.open(sideDir)
      for (let i = 0; i < COUNT; i += 1) {
        const result = ckpt.runOnce(`step-${i}`, () => {
          if (side.admit(`exec-${i}`)) {
            writeFileSync(join(sideDir, `exec-${i}`), '1')
          }
          return { v: i * 2 }
        })
        if (result.replayed) {
          replayed += 1
        }
        expect(result.value.v).toBe(i * 2)
        writeFileSync(join(ackDir, String(i)), '1')
      }
      ckpt.close()
      side.close()

      // Exactly one side effect per step, read from the admission journal —
      // the journal is the decision record, so its key set is race-free
      // (a kill between admit and the marker file still leaves the key
      // admitted exactly once, and the parent's re-execution dedupes).
      const executed = side.keys()
      expect(executed.length).toBe(COUNT)
      for (let i = 0; i < COUNT; i += 1) {
        expect(executed.includes(`exec-${i}`)).toBe(true)
      }
    }
    expect(replayed).toBeGreaterThan(0)
  }, 90_000)
})
