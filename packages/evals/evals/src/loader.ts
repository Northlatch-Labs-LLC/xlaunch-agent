/**
 * Task discovery and loading. A task directory is
 * `tasks/batch-<N>/<task-id>/` holding `manifest.json`, `fixtures/`,
 * `mock-success.json`, and `mock-failure.json`. Selection flags load ONLY
 * the selected tasks; a directory that is attempted but cannot be parsed is
 * a warning, never a crash, so auditors and CI can probe one task while
 * siblings are still being written.
 * @module @xlaunch/evals/loader
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { routeFor } from './catalog.ts'
import { validateManifest, validateMockScript } from './schema.ts'
import type { LoadedTask, MockAction } from './types.ts'

/** The shipped task tree, resolved from this module's location. */
export const DEFAULT_TASKS_ROOT = fileURLToPath(new URL('../tasks/', import.meta.url))

/** Which tasks a command loads. */
export interface TaskSelection {
  /** Load only this batch. */
  readonly batch?: number
  /** Load only this task id. */
  readonly id?: string
}

/** Why one attempted task directory could not load. */
export class TaskLoadError extends Error {}

/**
 * Read and parse one JSON file, naming the file in any failure.
 * @param path - absolute file path.
 * @param what - human-readable document name for errors.
 * @returns the parsed document.
 * @throws `TaskLoadError` when the file is missing or is not valid JSON.
 */
function readJsonFile(path: string, what: string): unknown {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error: unknown) {
    throw new TaskLoadError(`${what}: cannot read ${JSON.stringify(path)}: ${error instanceof Error ? error.message : String(error)}`)
  }
  try {
    return JSON.parse(text) as unknown
  } catch (error: unknown) {
    throw new TaskLoadError(`${what}: invalid JSON in ${JSON.stringify(path)}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Does this directory name match the `batch-<int>` shape? */
function isBatchDir(name: string): boolean {
  return /^batch-\d+$/u.test(name)
}

/**
 * Load one task directory: manifest, both mock scripts, fixtures directory.
 * @param dir - absolute task directory.
 * @returns the loaded task.
 * @throws `TaskLoadError` when any document is missing, unparsable, or fails
 * validation, or when the fixtures directory is absent.
 */
export function loadTaskDir(dir: string): LoadedTask {
  const manifest = validateManifest(readJsonFile(join(dir, 'manifest.json'), 'manifest'), dir)
  // Rejects unknown categories with the catalog's loud, named error.
  routeFor(manifest.category)
  const successScript: readonly MockAction[] = validateMockScript(readJsonFile(join(dir, 'mock-success.json'), 'mock-success script'), dir)
  const failureScript: readonly MockAction[] = validateMockScript(readJsonFile(join(dir, 'mock-failure.json'), 'mock-failure script'), dir)
  const fixturesDir = join(dir, manifest.fixturesDir)
  let fixtures: ReturnType<typeof statSync>
  try {
    fixtures = statSync(fixturesDir)
  } catch (error: unknown) {
    throw new TaskLoadError(`fixtures: ${manifest.fixturesDir} is missing under ${JSON.stringify(dir)}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!fixtures.isDirectory()) throw new TaskLoadError(`fixtures: ${manifest.fixturesDir} is not a directory under ${JSON.stringify(dir)}`)
  return { dir, manifest, fixturesDir, successScript, failureScript }
}

/**
 * Load the tasks selected by a `canary`/`run` invocation.
 *
 * Unattempted directories (filtered out by the selection) are never read.
 * Attempted directories that fail to load are reported through `warn` and
 * skipped; an empty result lets the caller fail loud rather than silently
 * score nothing.
 * @param tasksRoot - absolute tasks root (default {@link DEFAULT_TASKS_ROOT}).
 * @param selection - batch/id filter; both set means both must match.
 * @param warn - sink for per-task load warnings (stderr for the CLI).
 * @returns the loaded tasks, ordered by batch then id.
 */
export function loadTasks(tasksRoot: string, selection: TaskSelection, warn: (message: string) => void): LoadedTask[] {
  const root = tasksRoot.endsWith('/') ? tasksRoot : `${tasksRoot}/`
  const entries = readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && isBatchDir(entry.name))
    .map(entry => entry.name)
    .sort()
  const loaded: LoadedTask[] = []
  for (const batchDir of entries) {
    const batch = Number(batchDir.slice('batch-'.length))
    if (selection.batch !== undefined && batch !== selection.batch) continue
    const taskEntries = readdirSync(join(root, batchDir), { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
    for (const taskId of taskEntries) {
      if (selection.id !== undefined && taskId !== selection.id) continue
      const dir = join(root, batchDir, taskId)
      try {
        loaded.push(loadTaskDir(dir))
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        warn(`evals: skipping unusable task directory ${JSON.stringify(dir)}: ${message}`)
      }
    }
  }
  return loaded
}
