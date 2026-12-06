/**
 * The eval runner: materialize one task's fixtures into a fresh workspace,
 * drive it through a chosen agent driver, and evaluate the declarative
 * checks against the final workspace. Shared by `run` and `canary`.
 * @module @xlaunch/evals/runner
 */

import { evaluateChecks, summarizeFailures } from './checks.ts'
import { createWorkspace, removeWorkspace } from './workspace.ts'
import type { Driver, LoadedTask, TaskResult } from './types.ts'

/**
 * Run one task end to end: fresh fixture workspace, driver run, checks.
 * The workspace is always removed, on every path.
 * @param task - the loaded task to evaluate.
 * @param driver - the driver that performs the agent work.
 * @returns the task's result row; `passed` is false when the driver failed
 * or any check failed, with `error` naming why.
 */
export async function runTask(task: LoadedTask, driver: Driver): Promise<TaskResult> {
  const workspace = await createWorkspace(task.fixturesDir)
  try {
    const run = await driver.run(task.manifest, workspace)
    const usage = run.usage === undefined ? {} : { usage: run.usage }
    if (!run.ok) {
      return { id: task.manifest.id, category: task.manifest.category, passed: false, executed: false, error: run.error ?? 'driver failed', ...usage }
    }
    const results = evaluateChecks(workspace, task.manifest.checks)
    const error = summarizeFailures(results)
    const outcome = error === undefined
      ? { id: task.manifest.id, category: task.manifest.category, passed: true, executed: true }
      : { id: task.manifest.id, category: task.manifest.category, passed: false, executed: true, error }
    return { ...outcome, ...usage }
  } finally {
    await removeWorkspace(workspace)
  }
}

/** How one task discriminated in the canary. */
export interface CanaryVerdict {
  /** Task id. */
  readonly id: string
  /** Task category. */
  readonly category: string
  /** The success script passed every check. */
  readonly successPasses: boolean
  /** The failure script failed at least one check. */
  readonly failureFails: boolean
  /** Both ways hold; the task is usable in a suite. */
  readonly discriminated: boolean
  /** Why the task did not discriminate; absent when it did. */
  readonly error?: string
}

/**
 * Prove one task's verifier both ways: the mock-success script must pass
 * every check and the mock-failure script must fail at least one. Each
 * direction runs in its own fresh fixture workspace.
 * @param task - the loaded task.
 * @param successDriver - driver carrying the task's success script.
 * @param failureDriver - driver carrying the task's failure script.
 * @returns the discrimination verdict.
 */
export async function canaryTask(task: LoadedTask, successDriver: Driver, failureDriver: Driver): Promise<CanaryVerdict> {
  const success = await runTask(task, successDriver)
  const failure = await runTask(task, failureDriver)
  const error = !success.passed
    ? `mock-success must pass every check: ${success.error ?? 'unknown failure'}`
    : failure.passed
      ? 'mock-failure must fail at least one check, but every check passed'
      : undefined
  return {
    id: task.manifest.id,
    category: task.manifest.category,
    successPasses: success.passed,
    failureFails: !failure.passed,
    discriminated: error === undefined,
    ...error === undefined ? {} : { error },
  }
}
