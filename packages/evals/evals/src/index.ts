/**
 * Consumer interface for `@xlaunch/evals`: task loading and validation, the
 * check evaluator, both drivers, the runner, scorecard aggregation, alarm
 * comparison, and scorecard rendering. The CLI lives in `./cli.ts` and the
 * process entry in `./bin.ts`.
 * @module @xlaunch/evals
 */

export { compareScorecards, REGRESSION_EPSILON } from './alarm.ts'
export type { AlarmStatus, AlarmVerdict } from './alarm.ts'
export { EVAL_CATEGORIES, MODEL_CATALOG, routeFor } from './catalog.ts'
export type { CategoryRoute, EvalCategory } from './catalog.ts'
export { allPassed, evaluateCheck, evaluateChecks, summarizeFailures } from './checks.ts'
export type { CliInvocation, CliIo } from './cli.ts'
export { execute, main, parseArgs } from './cli.ts'
export { LiveDriver } from './driver-live.ts'
export type { LiveDriverOptions } from './driver-live.ts'
export { MockDriver } from './driver-mock.ts'
export { loadTaskDir, loadTasks, DEFAULT_TASKS_ROOT, TaskLoadError } from './loader.ts'
export type { TaskSelection } from './loader.ts'
export { canaryTask, runTask } from './runner.ts'
export type { CanaryVerdict } from './runner.ts'
export { renderScorecard } from './report.ts'
export { MANIFEST_SCHEMA, MOCK_SCRIPT_SCHEMA, SCORECARD_SCHEMA, TaskSchemaError, validateManifest, validateMockScript, validateScorecard } from './schema.ts'
export { buildScorecard } from './scorer.ts'
export type { CategoryTally, CategoryUsage, CheckType, CommandAction, CommandBinary, DeleteFileAction, Driver, DriverRun, FileAbsentCheck, FileContainsCheck, FileExistsCheck, LoadedTask, MockAction, MockActionType, Scorecard, TaskCheck, TaskConstraints, TaskManifest, TaskResult, WriteFileAction } from './types.ts'
export { CHECK_TYPES, COMMAND_BINARIES, MOCK_ACTION_TYPES } from './types.ts'
export type { RunUsage } from './usage.ts'
export { priceUsage, runUsageFromEvents, ZERO_USAGE } from './usage.ts'
export type { ModelPrice, PriceMap } from './usage.ts'
export { compareBudget, BUDGET_TOLERANCE_DEFAULT, meanBillableTokensPerRun } from './alarm.ts'
export type { BudgetVerdict } from './alarm.ts'
export { createWorkspace, removeWorkspace } from './workspace.ts'
