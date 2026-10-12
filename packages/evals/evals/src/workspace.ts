/**
 * Per-run workspace materialization: copy a task's fixtures into a fresh
 * temp directory so every driver run starts from the authored state and no
 * run observes another run's writes. A fixtures directory that needs a
 * pre-seeded git repo ships it as `.git-seed/` (the repo's `.git` under a
 * neutral name); materialization renames it to `.git` so mock actions and
 * `git` checks see a working repo. The rename exists because git cannot
 * track a literal `.git` directory inside another repository — staging
 * records a gitlink and the path component `.git` is invalid in the index —
 * so the seed could never be committed under its runtime name.
 * @module @xlaunch/evals/workspace
 */

import { cp, mkdtemp, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Prefix for eval workspace temp directories under the OS temp root. */
const WORKSPACE_TMP_PREFIX = 'xlaunch-evals-'

/** Name a pre-seeded repo ships under inside `fixtures/`. */
const GIT_SEED_DIRNAME = '.git-seed'

/**
 * Restore a shipped `.git-seed/` to its runtime `.git` name.
 * @param workspace - absolute workspace root holding the copied fixtures.
 * @returns fulfillment when the seed is restored, or immediately when the
 * fixtures carry no seed.
 */
async function restoreGitSeed(workspace: string): Promise<void> {
  const seed = join(workspace, GIT_SEED_DIRNAME)
  try {
    await rename(seed, join(workspace, '.git'))
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
}

/**
 * Create a fresh workspace directory and copy the task fixtures into it.
 * @param fixturesDir - absolute fixtures directory to copy.
 * @returns the absolute workspace path; the caller owns its cleanup.
 * @throws when the temp directory or the copy cannot be created, or when a
 * shipped `.git-seed` cannot be restored (a leftover `.git` in the fixtures
 * fails loud here rather than silently producing a broken repo).
 */
export async function createWorkspace(fixturesDir: string): Promise<string> {
  const workspace = await mkdtemp(join(tmpdir(), WORKSPACE_TMP_PREFIX))
  await cp(fixturesDir, workspace, { recursive: true, verbatimSymlinks: true })
  await restoreGitSeed(workspace)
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
