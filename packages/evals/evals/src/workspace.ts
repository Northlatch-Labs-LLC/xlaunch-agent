/**
 * Per-run workspace materialization: copy a task's fixtures into a fresh
 * temp directory so every driver run starts from the authored state and no
 * run observes another run's writes.
 * @module @xlaunch/evals/workspace
 */

import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Prefix for eval workspace temp directories under the OS temp root. */
const WORKSPACE_TMP_PREFIX = 'xlaunch-evals-'

/**
 * Create a fresh workspace directory and copy the task fixtures into it.
 * @param fixturesDir - absolute fixtures directory to copy.
 * @returns the absolute workspace path; the caller owns its cleanup.
 * @throws when the temp directory or the copy cannot be created.
 */
export async function createWorkspace(fixturesDir: string): Promise<string> {
  const workspace = await mkdtemp(join(tmpdir(), WORKSPACE_TMP_PREFIX))
  await cp(fixturesDir, workspace, { recursive: true, verbatimSymlinks: true })
  return workspace
}

/**
 * Remove a workspace created by {@link createWorkspace}. Missing directories
 * are fine — cleanup runs on success and failure paths alike.
 * @param workspace - the workspace to remove.
 * @returns fulfillment after removal settles.
 */
export async function removeWorkspace(workspace: string): Promise<void> {
  await rm(workspace, { recursive: true, force: true })
}
