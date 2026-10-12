/**
 * Check evaluation: file presence, absence, substring containment, and the
 * whitelisted `command_exit` verdicts, including workspace-escape refusal
 * and bounded failure detail.
 */

import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { allPassed, evaluateCheck, evaluateChecks, summarizeFailures } from '../src/checks.ts'

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function workspaceWith(files: Record<string, string>): Promise<string> {
  const workspace = await mkdtemp(join(tmpdir(), 'evals-checks-'))
  cleanups.push(async () => {
    const { rm } = await import('node:fs/promises')
    await rm(workspace, { recursive: true, force: true })
  })
  for (const [path, content] of Object.entries(files)) {
    const target = join(workspace, path)
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, content, 'utf8')
  }
  return workspace
}

describe('evaluateCheck', () => {
  it('passes file_exists for a present file and fails for a missing one', async () => {
    const workspace = await workspaceWith({ 'a.txt': 'x' })
    expect(evaluateCheck(workspace, { type: 'file_exists', path: 'a.txt' }).passed).toBe(true)
    const missing = evaluateCheck(workspace, { type: 'file_exists', path: 'missing.txt' })
    expect(missing.passed).toBe(false)
    expect(missing.detail).toContain('does not exist')
  })

  it('passes file_absent for a missing file and fails when it exists', async () => {
    const workspace = await workspaceWith({ 'a.txt.bak': 'x' })
    expect(evaluateCheck(workspace, { type: 'file_absent', path: 'gone.txt' }).passed).toBe(true)
    const present = evaluateCheck(workspace, { type: 'file_absent', path: 'a.txt.bak' })
    expect(present.passed).toBe(false)
    expect(present.detail).toContain('must be absent')
  })

  it('checks exact substring containment for file_contains', async () => {
    const workspace = await workspaceWith({ 'a.txt': 'Hello, Ada!' })
    expect(evaluateCheck(workspace, { type: 'file_contains', path: 'a.txt', text: 'Hello, Ada' }).passed).toBe(true)
    const miss = evaluateCheck(workspace, { type: 'file_contains', path: 'a.txt', text: 'Helo' })
    expect(miss.passed).toBe(false)
  })

  it('requires exit code 0 from command_exit and captures bounded detail', async () => {
    const workspace = await workspaceWith({ 'greeting.js': 'module.exports = () => "Helo"' })
    const pass = evaluateCheck(workspace, {
      type: 'command_exit',
      argv: ['node', '-e', 'process.exit(0)'],
    })
    expect(pass.passed).toBe(true)
    const fail = evaluateCheck(workspace, {
      type: 'command_exit',
      argv: ['node', '-e', 'process.stderr.write("boom"); process.exit(3)'],
    })
    expect(fail.passed).toBe(false)
    expect(fail.detail).toContain('exit code 3')
    expect(fail.detail).toContain('boom')
  })

  it('refuses command heads outside the whitelist and escaping paths', async () => {
    const workspace = await workspaceWith({})
    const forged = evaluateCheck(workspace, { type: 'command_exit', argv: ['bash', '-c', 'true'] })
    expect(forged.passed).toBe(false)
    expect(forged.detail).toContain('non-whitelisted command')
    const escape = evaluateCheck(workspace, { type: 'file_exists', path: '../outside.txt' })
    expect(escape.passed).toBe(false)
    expect(escape.detail).toContain('escapes the task workspace')
  })

  it('runs command_exit checks inside the task workspace', async () => {
    const workspace = await workspaceWith({ 'marker.txt': 'here' })
    const seesWorkspace = evaluateCheck(workspace, {
      type: 'command_exit',
      argv: ['node', '-e', 'require("node:fs").accessSync("marker.txt")'],
    })
    expect(seesWorkspace.passed).toBe(true)
  })
})

describe('evaluateChecks / summarizeFailures', () => {
  it('evaluates every check in order and summarizes each failure', async () => {
    const workspace = await workspaceWith({ 'good.txt': 'ok' })
    const results = evaluateChecks(workspace, [
      { type: 'file_exists', path: 'good.txt' },
      { type: 'file_exists', path: 'missing.txt' },
      { type: 'file_contains', path: 'good.txt', text: 'nope' },
    ])
    expect(results.map(result => result.passed)).toEqual([true, false, false])
    expect(allPassed(results)).toBe(false)
    const summary = summarizeFailures(results)
    expect(summary).toContain('file_exists missing.txt')
    expect(summary).toContain('file_contains good.txt')
    expect(summarizeFailures(results.slice(0, 1))).toBeUndefined()
  })
})
