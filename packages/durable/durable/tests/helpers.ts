/**
 * Shared helpers for the durable test suite: temp dirs, a child spawn
 * wrapper whose exit/error listeners attach before any kill window, and an
 * ack poll that resolves once a child has durably acknowledged its first
 * unit of work.
 * @module @xlaunch/durable/tests/helpers
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const testsDir = dirname(fileURLToPath(import.meta.url))
export const worktreeRoot = join(testsDir, '..', '..', '..')

export function freshDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** Spawns a test child under tsx; listeners attach before any kill window. */
export function spawnChild(helper: string, args: string[]): { child: ChildProcess; done: Promise<void> } {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', join(testsDir, helper), ...args],
    { cwd: worktreeRoot, stdio: 'ignore' },
  )
  const done = new Promise<void>((resolve, reject) => {
    child.on('exit', () =>{  resolve() })
    child.on('error', reject)
  })
  return { child, done }
}

/** Resolves once the child has durably acknowledged at least one unit. */
export async function waitFirstAck(ackDir: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (readdirSync(ackDir).some(f => f !== 'done' && /^\d+$/.test(f))) {
      return true
    }
    await sleep(20)
  }
  return false
}
