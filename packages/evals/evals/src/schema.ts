/**
 * Schemastery schemas and load-time assertions for eval tasks: manifests,
 * mock action scripts, on-disk scorecards, and the whitelist rules the
 * declarative check vocabulary enforces beyond the schema shape
 * (workspace-local relative paths, `node`/`git` command heads without git
 * shell escapes, integral budgets).
 *
 * @module @xlaunch/evals/schema
 */

import z from '@xlaunch/schemastery'
import { EVAL_CATEGORIES } from './catalog.ts'
import { COMMAND_BINARIES, MOCK_ACTION_TYPES } from './types.ts'
import type { MockAction, Scorecard, TaskCheck, TaskManifest } from './types.ts'

/** Why one authored task document cannot be used. */
export class TaskSchemaError extends TypeError {}

/**
 * Run one schema application, converting the validator's own error into a
 * {@link TaskSchemaError} that names the offending document.
 *
 * Callers cast the just-parsed JSON value to the schema's declared input
 * type at the call site: schemastery types a schema's input as its validated
 * output, and the value in hand is exactly the unknown the schema runtime
 * narrows.
 * @param validate - the deferred schema application.
 * @param what - human-readable document name for the error message.
 * @returns the validated value.
 */
function apply<T>(validate: () => T, what: string): T {
  try {
    return validate()
  } catch (error: unknown) {
    if (error instanceof TaskSchemaError) throw error
    throw new TaskSchemaError(`${what}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Workspace-relative path segments that would escape the task workspace. */
const PATH_ESCAPES = (value: string): boolean =>
  value === '' || value.startsWith('/') || value.split(/[\\/]/).includes('..')

/** Assert one authored workspace-relative path stays inside the workspace. */
function assertWorkspacePath(context: string, value: string): void {
  if (PATH_ESCAPES(value)) {
    throw new TaskSchemaError(`${context}: path ${JSON.stringify(value)} must be workspace-relative and stay inside the workspace`)
  }
}

/** Assert a command's head is one of the whitelisted binaries. */
function assertCommandHead(context: string, argv: readonly string[]): void {
  const head = argv[0]
  if (head === undefined || !(COMMAND_BINARIES as readonly string[]).includes(head)) {
    throw new TaskSchemaError(
      `${context}: argv[0] must be one of ${JSON.stringify(COMMAND_BINARIES)}, got ${JSON.stringify(head ?? null)}`,
    )
  }
  const escape = commandShellEscape(argv)
  if (escape !== undefined) throw new TaskSchemaError(`${context}: ${escape}`)
}

/**
 * Why one whitelisted-head command argv carries a shell escape, or
 * `undefined` when it does not.
 *
 * The whitelist bounds which interpreters may run, not what those
 * interpreters can do — a `node -e` script is author-authored code with
 * node's own powers, and that is fine: the scripts are reviewed data. What
 * IS blocked is argv that makes git shell out behind the declarative model:
 * `-c alias.x='!<cmd>'` (git runs alias values through a shell, so the
 * spawn's `shell: false` does not contain them) and any `!`-prefixed value.
 * @param argv - the full command argv; `argv[0]` is the already-validated head.
 * @returns the rejection reason, or `undefined` when the argv is clean.
 */
export function commandShellEscape(argv: readonly string[]): string | undefined {
  if (argv[0] !== 'git') return undefined
  for (const arg of argv.slice(1)) {
    if (arg.startsWith('!')) {
      return `git argv element ${JSON.stringify(arg)} starts with '!': git runs alias values through a shell`
    }
    if (arg.startsWith('alias.')) {
      return `git argv element ${JSON.stringify(arg)} defines a command alias: alias values may shell out`
    }
  }
  return undefined
}

/** Assert a numeric field is a whole number at least `min`. */
function assertIntAtLeast(context: string, value: number, min: number): void {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new TaskSchemaError(`${context}: must be an integer >= ${min}, got ${JSON.stringify(value)}`)
  }
}

/** One declarative check, shape-validated; whitelist rules assert separately. */
const checkSchema: z<TaskCheck> = z.union([
  z.object({ type: z.const('file_exists').required(), path: z.string().required() }),
  z.object({ type: z.const('file_absent').required(), path: z.string().required() }),
  z.object({ type: z.const('file_contains').required(), path: z.string().required(), text: z.string().required() }),
  z.object({ type: z.const('command_exit').required(), argv: z.array(z.string()).required() }),
])

/** One mock action, shape-validated; whitelist rules assert separately. */
const actionSchema: z<MockAction> = z.union([
  z.object({ type: z.const('write_file').required(), path: z.string().required(), content: z.string().required() }),
  z.object({ type: z.const('delete_file').required(), path: z.string().required() }),
  z.object({ type: z.const('command').required(), argv: z.array(z.string()).required() }),
])

/**
 * The task manifest schema. `category` validates against the evidence
 * catalog's ten categories (`catalog.ts`), which own the vocabulary.
 */
export const MANIFEST_SCHEMA: z<TaskManifest> = z.object({
  id: z.string().required(),
  batch: z.number().required(),
  category: z.union(EVAL_CATEGORIES),
  title: z.string().required(),
  prompt: z.string().required(),
  fixturesDir: z.string().required(),
  checks: z.array(checkSchema).required(),
  constraints: z.object({ maxSteps: z.number().required() }),
  notes: z.string(),
})

/** A scripted action list: the complete content of `mock-success.json` / `mock-failure.json`. */
export const MOCK_SCRIPT_SCHEMA: z<MockAction[]> = z.array(actionSchema)

/** A scorecard as read back from disk (`alarm --baseline/--current`, `report`). */
export const SCORECARD_SCHEMA: z<Scorecard> = z.object({
  mode: z.union(['mock', 'live']),
  suite: z.string(),
  passed: z.number(),
  failed: z.number(),
  total: z.number(),
  passRate: z.number(),
  byCategory: z.dict(z.object({ passed: z.number(), failed: z.number(), total: z.number() })),
  usageByCategory: z.dict(z.object({
    inputTokens: z.number(),
    outputTokens: z.number(),
    cacheReadTokens: z.number(),
    cacheWriteTokens: z.number(),
    runsCounted: z.number(),
  })),
  generatedAt: z.string(),
})

/**
 * Validate one parsed `manifest.json` against the schema and the check
 * whitelist. Unknown check types, escaping paths, non-`node`/`git` command
 * heads, and non-integral budgets reject here — misconfiguration fails loud
 * at load, never mid-run.
 * @param raw - the parsed manifest document.
 * @param context - human-readable origin (task directory or file path) for error messages.
 * @returns the validated manifest.
 */
export function validateManifest(raw: unknown, context: string): TaskManifest {
  const manifest = apply(() => MANIFEST_SCHEMA(raw as TaskManifest), `manifest of ${context}`)
  assertIntAtLeast(`${context}: batch`, manifest.batch, 0)
  assertIntAtLeast(`${context}: constraints.maxSteps`, manifest.constraints.maxSteps, 1)
  if (manifest.prompt.trim() === '') throw new TaskSchemaError(`${context}: prompt must not be empty`)
  if (manifest.fixturesDir === '' || PATH_ESCAPES(manifest.fixturesDir)) {
    throw new TaskSchemaError(`${context}: fixturesDir ${JSON.stringify(manifest.fixturesDir)} must name a workspace-local directory`)
  }
  for (const [index, check] of manifest.checks.entries()) {
    const label = `${context}: checks[${index}]`
    if (check.type === 'command_exit') assertCommandHead(label, check.argv)
    else assertWorkspacePath(label, check.path)
  }
  return manifest
}

/**
 * Validate one parsed `mock-success.json` / `mock-failure.json` document.
 * Unknown action types, escaping paths, non-`node`/`git` command heads, and
 * git shell escapes reject here, so a mock replay runs only the whitelisted
 * interpreters against workspace-local paths. The scripts themselves remain
 * trusted author data: the whitelist bounds which interpreters replay, not
 * what those interpreters can do.
 * @param raw - the parsed action-list document.
 * @param context - human-readable origin for error messages.
 * @returns the validated script.
 */
export function validateMockScript(raw: unknown, context: string): readonly MockAction[] {
  const actions = apply(() => MOCK_SCRIPT_SCHEMA(raw as MockAction[]), `mock script of ${context}`)
  if (!Array.isArray(actions)) throw new TaskSchemaError(`${context}: script must be a JSON array of actions`)
  for (const [index, action] of actions.entries()) {
    const label = `${context}: actions[${index}] (${action.type}; expected one of ${JSON.stringify(MOCK_ACTION_TYPES)})`
    if (action.type === 'command') assertCommandHead(label, action.argv)
    else assertWorkspacePath(label, action.path)
  }
  return actions
}

/**
 * Validate one scorecard read back from disk.
 * @param raw - the parsed scorecard document.
 * @param context - human-readable origin (file path) for error messages.
 * @returns the validated scorecard.
 */
export function validateScorecard(raw: unknown, context: string): Scorecard {
  return apply(() => SCORECARD_SCHEMA(raw as Scorecard), `scorecard ${context}`)
}
