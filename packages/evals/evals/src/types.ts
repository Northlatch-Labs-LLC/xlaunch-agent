/**
 * Task-dir eval vocabulary: manifests, declarative checks, mock action
 * scripts, driver outcomes, and scorecards. Runtime construction and
 * validation live in `schema.ts`; this module carries types only.
 * @module @xlaunch/evals/types
 */

import type { EvalCategory } from './catalog.ts'
import type { RunUsage } from './usage.ts'
export type { RunUsage } from './usage.ts'

/** The declarative check discriminants a manifest may name. */
export const CHECK_TYPES = ['file_exists', 'file_absent', 'file_contains', 'command_exit'] as const

/** One {@link CHECK_TYPES} member. */
export type CheckType = (typeof CHECK_TYPES)[number]

/** Binaries a `command_exit` check may execute inside the task workspace. */
export const COMMAND_BINARIES = ['node', 'git'] as const

/** One {@link COMMAND_BINARIES} member. */
export type CommandBinary = (typeof COMMAND_BINARIES)[number]

/** The workspace must hold this file. */
export interface FileExistsCheck {
  readonly type: 'file_exists'
  /** Workspace-relative path; must stay inside the workspace. */
  readonly path: string
}

/** The workspace must not hold this file. */
export interface FileAbsentCheck {
  readonly type: 'file_absent'
  /** Workspace-relative path; must stay inside the workspace. */
  readonly path: string
}

/** The workspace file must contain this exact substring. */
export interface FileContainsCheck {
  readonly type: 'file_contains'
  /** Workspace-relative path; must stay inside the workspace. */
  readonly path: string
  /** Exact substring the file content must include. */
  readonly text: string
}

/** The command must exit 0 when run inside the task workspace. */
export interface CommandExitCheck {
  readonly type: 'command_exit'
  /** argv run without a shell; `argv[0]` is a {@link CommandBinary}. Mutable: schema-validated author data. */
  readonly argv: string[]
}

/** One declarative, deterministic check evaluated on the task workspace alone. */
export type TaskCheck = FileExistsCheck | FileAbsentCheck | FileContainsCheck | CommandExitCheck

/** Work and tool budget a task grants the agent. */
export interface TaskConstraints {
  /** Maximum loop steps the run may consume; excess fails the run. */
  readonly maxSteps: number
}

/** One eval task as authored in `tasks/batch-<N>/<task-id>/manifest.json`. */
export interface TaskManifest {
  /** Unique task id; the task directory name. */
  readonly id: string
  /** Batch the task ships in. */
  readonly batch: number
  /** One of the ten evidence-catalog categories; see `catalog.ts`. */
  readonly category: EvalCategory
  /** Human-readable one-liner. */
  readonly title: string
  /** The realistic instruction the agent receives as its prompt. */
  readonly prompt: string
  /** Workspace-relative fixtures directory copied to a temp dir per run. */
  readonly fixturesDir: string
  /** Declarative pass/fail conditions evaluated on the final workspace. Mutable array: schema-validated author data. */
  readonly checks: TaskCheck[]
  /** Step budget for the run. */
  readonly constraints: TaskConstraints
  /** Authoring context for maintainers; never reaches the agent. */
  readonly notes?: string
}

/** Deterministic workspace mutations a mock driver replays, in order. */
export const MOCK_ACTION_TYPES = ['write_file', 'delete_file', 'command'] as const

/** One {@link MOCK_ACTION_TYPES} member. */
export type MockActionType = (typeof MOCK_ACTION_TYPES)[number]

/** Create (or overwrite) one workspace file. */
export interface WriteFileAction {
  readonly type: 'write_file'
  /** Workspace-relative path; must stay inside the workspace. */
  readonly path: string
  /** Complete file content written verbatim. */
  readonly content: string
}

/** Remove one workspace file (missing files are a script defect, not a failure). */
export interface DeleteFileAction {
  readonly type: 'delete_file'
  /** Workspace-relative path; must stay inside the workspace. */
  readonly path: string
}

/** Run a `node`/`git` command inside the workspace; output is recorded, not judged. */
export interface CommandAction {
  readonly type: 'command'
  /** argv run without a shell; `argv[0]` is a {@link CommandBinary}. Mutable: schema-validated author data. */
  readonly argv: string[]
}

/** One scripted mock-driver step. */
export type MockAction = WriteFileAction | DeleteFileAction | CommandAction

/** How a finished run left the workspace, before checks are consulted. */
export interface DriverRun {
  /** False when the driver itself failed (budget overrun, transport loss); check results then do not decide the task. */
  readonly ok: boolean
  /** Why the driver failed; absent on success. */
  readonly error?: string
  /** Steps the run consumed (mock: actions replayed; live: observed `step/start` events). */
  readonly stepsUsed: number
  /** Final assistant text for live runs; empty for mock runs. */
  readonly finalResponse?: string
  /**
   * Provider-reported token totals for the run; absent when the driver
   * cannot observe usage (the mock driver reports the zero-usage row, so
   * every completed run is aggregatable).
   */
  readonly usage?: RunUsage
}

/** One agent session driver: drives one task to completion in one workspace. */
export interface Driver {
  /** `mock` or `live`; names the scorecard mode. */
  readonly mode: 'mock' | 'live'
  /** Drive one task to completion inside `workspace`, which already holds the fixtures. */
  run(task: TaskManifest, workspace: string): Promise<DriverRun>
}

/** One evaluated check. */
export interface CheckResult {
  /** The check as authored. */
  readonly check: TaskCheck
  /** Whether the workspace satisfied it. */
  readonly passed: boolean
  /** Bounded human-readable detail for failures; absent on success. */
  readonly detail?: string
}

/** One task's row in a results JSONL file and the scorecard input. */
export interface TaskResult {
  /** Task id. */
  readonly id: string
  /** Task category. */
  readonly category: string
  /**
   * Whether the driver completed the run at all; false names an execution
   * failure (budget overrun, transport loss). Execution success and check
   * success are separate axes: a degraded run executes every task and still
   * fails most of its checks.
   */
  readonly executed: boolean
  /** Whether every check passed. */
  readonly passed: boolean
  /** Failure reason (driver error or failing check summary); absent on success. */
  readonly error?: string
  /** Summed provider-reported token totals; present whenever the driver reported usage. */
  readonly usage?: RunUsage
}

/** Per-category pass/fail tally inside a scorecard. */
export interface CategoryTally {
  readonly passed: number
  readonly failed: number
  readonly total: number
}

/** Per-category token accounting inside a scorecard: sums over executed runs. */
export interface CategoryUsage {
  /** Summed provider-reported input tokens (cache misses), over runs reporting usage. */
  readonly inputTokens: number
  /** Summed provider-reported output tokens. */
  readonly outputTokens: number
  /** Summed provider-reported cache-read tokens. */
  readonly cacheReadTokens: number
  /** Summed provider-reported cache-write tokens. */
  readonly cacheWriteTokens: number
  /** How many runs contributed usage (mock runs and non-reporting providers contribute the zero row). */
  readonly runsCounted: number
}

/** Aggregate outcome of one suite run; the `alarm` command's comparison unit. */
export interface Scorecard {
  /** Driver mode the suite ran in; `alarm` compares same-mode scorecards only. */
  readonly mode: 'mock' | 'live'
  /** Which selection ran: `all`, `batch/<N>`, or `task/<id>`. */
  readonly suite: string
  readonly passed: number
  readonly failed: number
  readonly total: number
  /** `passed / total`; 1 for an empty suite (vacuously all passing). */
  readonly passRate: number
  /** Tally per category present in the suite. */
  readonly byCategory: Readonly<Record<string, CategoryTally>>
  /**
   * Token accounting per category, over runs that reported usage; present
   * when at least one run in the suite carried usage. Cost regression
   * compares these means (see `compareBudget`).
   */
  readonly usageByCategory?: Readonly<Record<string, CategoryUsage>>
  /** ISO-8601 generation timestamp. */
  readonly generatedAt: string
}

/** A loaded task: validated manifest plus its two mock scripts and fixtures. */
export interface LoadedTask {
  /** Absolute task directory. */
  readonly dir: string
  readonly manifest: TaskManifest
  /** Absolute fixtures directory named by the manifest. */
  readonly fixturesDir: string
  /** Scripted actions that genuinely accomplish the task. */
  readonly successScript: readonly MockAction[]
  /** The near-miss a real model might produce; must fail at least one check. */
  readonly failureScript: readonly MockAction[]
}
