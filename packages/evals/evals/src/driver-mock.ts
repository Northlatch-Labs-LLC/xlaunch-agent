/**
 * The mock driver: replays a task's scripted action list deterministically —
 * no network, no model, no clock. It exists so CI is hermetic and so the
 * verifier is proven both ways: `mock-success.json` must pass the checks and
 * `mock-failure.json` must fail them.
 * @module @xlaunch/evals/driver-mock
 */

import { mkdir, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, isAbsolute, join, resolve as resolvePath } from 'node:path'
import { commandShellEscape } from './schema.ts'
import type { Driver, DriverRun, MockAction, TaskManifest } from './types.ts'
import { ZERO_USAGE } from './usage.ts'

/** Wall-clock bound for one mock `command` action. */
const MOCK_COMMAND_TIMEOUT_MS = 30_000

/**
 * Resolve a scripted action's workspace-relative path, refusing escapes.
 * @param workspace - absolute workspace root.
 * @param actionPath - the authored action path.
 * @param action - the authored action, for error messages.
 * @returns the absolute target path.
 * @throws when the path is absolute or escapes the workspace.
 */
function resolveActionPath(workspace: string, actionPath: string, action: MockAction): string {
  if (isAbsolute(actionPath) || resolvePath(workspace, actionPath).startsWith('..')) {
    throw new Error(`mock action ${JSON.stringify(action)}: path must stay inside the workspace`)
  }
  return join(workspace, actionPath)
}

/**
 * Replay one action against the workspace.
 * @param workspace - absolute workspace root.
 * @param action - the scripted action.
 * @throws when a write cannot be created; a failing scripted command is the
 * model's observed reality and replays on, so it does not throw.
 */
async function applyAction(workspace: string, action: MockAction): Promise<void> {
  if (action.type === 'write_file') {
    const target = resolveActionPath(workspace, action.path, action)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, action.content, 'utf8')
    return
  }
  if (action.type === 'delete_file') {
    const target = resolveActionPath(workspace, action.path, action)
    await rm(target, { force: true })
    return
  }
  const head = action.argv[0]
  if (head !== 'node' && head !== 'git') {
    throw new Error(`mock action command ${JSON.stringify(action.argv)}: argv[0] must be node or git`)
  }
  // Re-checked at replay so a forged action cannot carry what the schema
  // rejects at load: git shell escapes behind the declarative model.
  const escape = commandShellEscape(action.argv)
  if (escape !== undefined) {
    throw new Error(`mock action command ${JSON.stringify(action.argv)}: ${escape}`)
  }
  // The script replays regardless of the command's exit code: a failing
  // command is the model's observed reality, and the checks judge the result.
  spawnSync(head === 'node' ? process.execPath : head, action.argv.slice(1), {
    cwd: workspace,
    stdio: ['ignore', 'ignore', 'ignore'],
    timeout: MOCK_COMMAND_TIMEOUT_MS,
    killSignal: 'SIGKILL',
    shell: false,
    env: { ...process.env, NO_COLOR: '1' },
  })
}

/** Mock driver replaying one fixed script for every task it runs. */
export class MockDriver implements Driver {
  readonly mode = 'mock' as const

  #script: readonly MockAction[]

  /**
   * @param script - the scripted action list to replay, validated by `validateMockScript`.
   */
  constructor(script: readonly MockAction[]) {
    this.#script = script
  }

  /**
   * Replay the script into the workspace, in order.
   * @param task - the task whose `constraints.maxSteps` bounds the script.
   * @param workspace - absolute workspace root already holding the fixtures.
   * @returns the run outcome; `ok: false` only when the script overruns the budget.
   */
  async run(task: TaskManifest, workspace: string): Promise<DriverRun> {
    if (this.#script.length > task.constraints.maxSteps) {
      return {
        ok: false,
        error: `mock script uses ${String(this.#script.length)} actions but constraints.maxSteps is ${String(task.constraints.maxSteps)}`,
        stepsUsed: 0,
      }
    }
    for (const action of this.#script) {
      await applyAction(workspace, action)
    }
    // Mock runs consume no model tokens; the zero-usage row keeps every
    // completed run aggregatable for the cost columns.
    return { ok: true, stepsUsed: this.#script.length, usage: ZERO_USAGE }
  }
}
