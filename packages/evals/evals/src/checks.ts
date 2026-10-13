/**
 * Declarative check evaluation. Checks are deterministic on the fixture
 * workspace alone: file presence, absence, exact-substring containment, and
 * a zero exit from a whitelisted `node`/`git` command run without a shell
 * and without git shell escapes. The `node` scripts are trusted author data
 * and run with node's own powers — the whitelist bounds the interpreters,
 * not what they can do; no clock, no executables beyond the two heads.
 * @module @xlaunch/evals/checks
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { commandShellEscape } from './schema.ts'
import type { CheckResult, TaskCheck } from './types.ts'

/** Wall-clock bound for one `command_exit` check. */
const COMMAND_CHECK_TIMEOUT_MS = 30_000

/** Largest command output captured for failure detail, in bytes. */
const MAX_COMMAND_DETAIL_BYTES = 4_000

/**
 * Bound one command's captured output for a check detail line.
 * @param output - raw captured stream text.
 * @returns a single-line, bounded excerpt.
 */
function boundedDetail(output: string): string {
  const flat = output.replaceAll(/\s+/gu, ' ').trim()
  return flat.length <= MAX_COMMAND_DETAIL_BYTES ? flat : `${flat.slice(0, MAX_COMMAND_DETAIL_BYTES)}…`
}

/**
 * Resolve a check's workspace-relative path, refusing escapes and absolute
 * paths (the schema asserts relative authoring; this re-checks the same
 * fact at evaluation so a forged check object cannot leave the workspace).
 * @param workspace - absolute task workspace root.
 * @param checkPath - the check's authored path.
 * @returns the absolute path, or undefined when it escapes the workspace.
 */
function resolveInsideWorkspace(workspace: string, checkPath: string): string | undefined {
  if (isAbsolute(checkPath)) return undefined
  const resolved = resolve(workspace, checkPath)
  const rel = relative(workspace, resolved)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return undefined
  return resolved
}

/**
 * Evaluate one `command_exit` check: run argv (head `node` resolved to the
 * running Node for hermeticity, `git` from PATH) inside the workspace
 * without a shell and require exit code 0.
 * @param workspace - absolute task workspace root.
 * @param argv - the check's argv; `argv[0]` is `node` or `git`.
 * @returns the check result with a bounded failure detail.
 */
function evaluateCommandExit(workspace: string, argv: string[]): CheckResult {
  const check: TaskCheck = { type: 'command_exit', argv }
  const head = argv[0]
  if (head !== 'node' && head !== 'git') {
    return { check, passed: false, detail: `non-whitelisted command ${JSON.stringify(head ?? null)}` }
  }
  // Re-checked at evaluation so a forged check object cannot carry what the
  // schema rejects at load: git shell escapes behind the declarative model.
  const escape = commandShellEscape(argv)
  if (escape !== undefined) {
    return { check, passed: false, detail: escape }
  }
  const command = head === 'node' ? process.execPath : head
  const run = spawnSync(command, argv.slice(1), {
    cwd: workspace,
    encoding: 'utf8',
    timeout: COMMAND_CHECK_TIMEOUT_MS,
    killSignal: 'SIGKILL',
    maxBuffer: 8 * 1024 * 1024,
    shell: false,
    env: { ...process.env, NO_COLOR: '1' },
  })
  if (run.error !== undefined) {
    return { check, passed: false, detail: `spawn failed: ${run.error.message}` }
  }
  if (run.status === 0) return { check, passed: true }
  const why = run.signal !== null ? `killed by ${run.signal}` : `exit code ${String(run.status)}`
  const stderr = boundedDetail(run.stderr)
  const stdout = boundedDetail(run.stdout)
  const detail = [why, stdout === '' ? undefined : `stdout: ${stdout}`, stderr === '' ? undefined : `stderr: ${stderr}`]
    .filter(part => part !== undefined)
    .join('; ')
  return { check, passed: false, detail }
}

/**
 * Evaluate one check against the workspace.
 * @param workspace - absolute task workspace root holding the materialized fixtures.
 * @param check - the declarative check.
 * @returns the check result; a failed check carries bounded, single-line detail.
 */
export function evaluateCheck(workspace: string, check: TaskCheck): CheckResult {
  if (check.type === 'command_exit') return evaluateCommandExit(workspace, check.argv)
  const target = resolveInsideWorkspace(workspace, check.path)
  if (target === undefined) {
    return { check, passed: false, detail: `path ${JSON.stringify(check.path)} escapes the task workspace` }
  }
  if (check.type === 'file_absent') {
    const present = existsSync(target)
    return present
      ? { check, passed: false, detail: `${check.path} exists but must be absent` }
      : { check, passed: true }
  }
  if (!existsSync(target)) {
    return { check, passed: false, detail: `${check.path} does not exist` }
  }
  if (check.type === 'file_exists') return { check, passed: true }
  const content = readFileSync(target, 'utf8')
  return content.includes(check.text)
    ? { check, passed: true }
    : { check, passed: false, detail: `${check.path} does not contain ${JSON.stringify(check.text)}` }
}

/**
 * Evaluate a manifest's whole check list. Every check runs — the result
 * names each failure, not just the first.
 * @param workspace - absolute task workspace root.
 * @param checks - the manifest's checks.
 * @returns one result per check, in authored order.
 */
export function evaluateChecks(workspace: string, checks: readonly TaskCheck[]): CheckResult[] {
  const root = resolve(workspace)
  return checks.map(check => evaluateCheck(root, check))
}

/**
 * Summarize failed checks into the task's `error` line.
 * @param results - evaluated checks.
 * @returns a bounded multi-failure summary; undefined when every check passed.
 */
export function summarizeFailures(results: readonly CheckResult[]): string | undefined {
  const failed = results.filter(result => !result.passed)
  if (failed.length === 0) return undefined
  return failed.map((result) => {
    const label = result.check.type === 'command_exit'
      ? `command_exit ${JSON.stringify(result.check.argv)}`
      : `${result.check.type} ${result.check.path}`
    return `${label}${result.detail === undefined ? '' : `: ${result.detail}`}`
  }).join(' | ')
}

/**
 * Convenience guard used by drivers and tests.
 * @param results - evaluated checks.
 * @returns whether every check passed.
 */
export function allPassed(results: readonly CheckResult[]): boolean {
  return results.every(result => result.passed)
}
