/**
 * The `xlaunch-evals` command implementations: `run`, `canary`, `alarm`, and
 * `report`. Every command loads tasks through `loader.ts` (selection flags
 * load only the selected tasks; unusable siblings warn and skip) and reports
 * through injected streams so tests can drive the CLI in-process.
 * @module @xlaunch/evals/cli
 */

import { readFile, writeFile } from 'node:fs/promises'
import { routeFor } from './catalog.ts'
import { BUDGET_TOLERANCE_DEFAULT, compareBudget, compareScorecards } from './alarm.ts'
import { loadTasks, DEFAULT_TASKS_ROOT } from './loader.ts'
import { LiveDriver } from './driver-live.ts'
import { MockDriver } from './driver-mock.ts'
import { renderScorecard } from './report.ts'
import { canaryTask, runTask } from './runner.ts'
import { buildScorecard } from './scorer.ts'
import { validateScorecard } from './schema.ts'
import type { Driver, LoadedTask } from './types.ts'
import type { TaskSelection } from './loader.ts'

/** Output streams the CLI writes to. */
export interface CliIo {
  /** Progress and human-readable results. */
  readonly stdout: (text: string) => void
  /** Warnings and failures. */
  readonly stderr: (text: string) => void
}

/** Parsed `xlaunch-evals` invocation before command dispatch. */
export type CliInvocation =
  | { readonly command: 'run'; readonly mode: 'mock' | 'live'; readonly mockScript: 'success' | 'failure'; readonly selection: TaskSelection; readonly out: string; readonly tasksRoot: string }
  | { readonly command: 'canary'; readonly selection: TaskSelection; readonly tasksRoot: string }
  | { readonly command: 'alarm'; readonly baseline: string; readonly current: string; readonly budget: boolean; readonly tolerance: number }
  | { readonly command: 'report'; readonly scorecardPath: string }

/** A CLI argument error: usage problems exit 2. */
export class CliUsageError extends Error {}

/** One accepted flag per command. */
const FLAGS: Record<string, 'mode' | 'mock-script' | 'batch' | 'id' | 'out' | 'tasks-root' | 'baseline' | 'current' | 'budget' | 'tolerance'> = {
  '--mode': 'mode',
  '--mock-script': 'mock-script',
  '--batch': 'batch',
  '--id': 'id',
  '--out': 'out',
  '--tasks-root': 'tasks-root',
  '--baseline': 'baseline',
  '--current': 'current',
  '--budget': 'budget',
  '--tolerance': 'tolerance',
}

/** Commands and the flags each accepts. */
const COMMAND_FLAGS: Record<string, readonly string[]> = {
  run: ['--mode', '--mock-script', '--batch', '--id', '--out', '--tasks-root'],
  canary: ['--batch', '--id', '--tasks-root'],
  alarm: ['--baseline', '--current', '--budget', '--tolerance'],
  report: [],
}

/**
 * Parse `xlaunch-evals` arguments.
 * @param argv - arguments after the program name.
 * @returns the parsed invocation.
 * @throws `CliUsageError` for an unknown command, unknown flag, missing
 * value, or a missing required flag/argument.
 */
export function parseArgs(argv: readonly string[]): CliInvocation {
  if (argv.length === 0) {
    throw new CliUsageError('usage: xlaunch-evals <run|canary|alarm|report> [flags]')
  }
  const command = argv[0]
  const allowed = COMMAND_FLAGS[command ?? '']
  if (allowed === undefined) {
    throw new CliUsageError(`unknown command ${JSON.stringify(command ?? '')}; expected run, canary, alarm, or report`)
  }
  const values = new Map<string, string>()
  const positional: string[] = []
  // A leading `--` separator (the `pnpm run evals:run -- --out x` spelling)
  // only separates package-manager plumbing; it is not a flag or an argument.
  for (let index = argv[1] === '--' ? 2 : 1; index < argv.length; index++) {
    const token = argv[index]
    if (token === undefined) break
    const flag = FLAGS[token]
    if (flag === undefined) {
      if (token.startsWith('--')) throw new CliUsageError(`unknown flag ${JSON.stringify(token)} for ${command}`)
      positional.push(token)
      continue
    }
    if (!allowed.includes(token)) throw new CliUsageError(`flag ${token} is not accepted by ${command}`)
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new CliUsageError(`flag ${token} requires a value`)
    }
    values.set(token, value)
    index += 1
  }
  const selection: { batch?: number; id?: string } = {}
  const rawBatch = values.get('--batch')
  const rawId = values.get('--id')
  if (rawBatch !== undefined) selection.batch = parseIntegerFlag('--batch', rawBatch)
  if (rawId !== undefined) selection.id = rawId
  const taskSelection: TaskSelection = selection
  switch (command) {
    case 'run': {
      const mode = values.get('--mode') ?? 'mock'
      if (mode !== 'mock' && mode !== 'live') {
        throw new CliUsageError(`--mode must be mock or live, got ${JSON.stringify(mode)}`)
      }
      const rawMockScript = values.get('--mock-script')
      if (rawMockScript !== undefined && rawMockScript !== 'success' && rawMockScript !== 'failure') {
        throw new CliUsageError(`--mock-script must be success or failure, got ${JSON.stringify(rawMockScript)}`)
      }
      const mockScript = rawMockScript ?? 'success'
      if (mode === 'live' && mockScript !== 'success') {
        throw new CliUsageError('--mock-script is only valid with --mode mock; live runs always drive the task prompt')
      }
      return {
        command: 'run',
        mode,
        mockScript,
        selection: taskSelection,
        out: values.get('--out') ?? 'evals-scorecard.json',
        tasksRoot: values.get('--tasks-root') ?? DEFAULT_TASKS_ROOT,
      }
    }
    case 'canary':
      return {
        command: 'canary',
        selection: taskSelection,
        tasksRoot: values.get('--tasks-root') ?? DEFAULT_TASKS_ROOT,
      }
    case 'alarm': {
      const baseline = values.get('--baseline')
      const current = values.get('--current')
      if (baseline === undefined || current === undefined) {
        throw new CliUsageError('alarm requires --baseline <scorecard.json> --current <scorecard.json>')
      }
      const budget = values.get('--budget') === 'true'
      const rawTolerance = values.get('--tolerance')
      let tolerance = BUDGET_TOLERANCE_DEFAULT
      if (rawTolerance !== undefined) {
        tolerance = Number.parseFloat(rawTolerance)
        if (!Number.isFinite(tolerance) || tolerance < 0) {
          throw new CliUsageError(`--tolerance must be a non-negative number, got ${JSON.stringify(rawTolerance)}`)
        }
      }
      return { command: 'alarm', baseline, current, budget, tolerance }
    }
    case 'report': {
      const scorecardPath = positional[0]
      if (scorecardPath === undefined) throw new CliUsageError('report requires one scorecard.json argument')
      return { command: 'report', scorecardPath }
    }
    default:
      throw new CliUsageError(`unknown command ${JSON.stringify(command ?? '')}`)
  }
}

/** Parse an integer-valued flag, rejecting non-integers loudly. */
function parseIntegerFlag(name: string, raw: string | undefined): number {
  const value = Number(raw)
  if (raw === undefined || raw === '' || !Number.isSafeInteger(value) || value < 0) {
    throw new CliUsageError(`${name} must be a non-negative integer, got ${JSON.stringify(raw ?? null)}`)
  }
  return value
}

/** Which selection label names the scorecard's `suite`. */
function suiteLabel(selection: TaskSelection): string {
  if (selection.id !== undefined) return `task/${selection.id}`
  if (selection.batch !== undefined) return `batch/${String(selection.batch)}`
  return 'all'
}

/** The stderr warning sink shared by task loading in the CLI. */
function warnTo(io: CliIo): (message: string) => void {
  return (message) => { io.stderr(`${message}\n`) }
}

/** Refuse to score an empty selection: silence would read as a pass. */
function requireTasks(tasks: readonly LoadedTask[], selection: TaskSelection): readonly LoadedTask[] {
  if (tasks.length === 0) {
    const filter = selection.id !== undefined ? ` id ${JSON.stringify(selection.id)}` : ''
    const batch = selection.batch !== undefined ? ` batch ${String(selection.batch)}` : ''
    throw new CliUsageError(`no eval tasks matched${batch}${filter} under the tasks root`)
  }
  return tasks
}

/** The mock driver one of a task's scripts drives: `success` replays the genuine accomplishment, `failure` the near-miss. */
function mockDriverFor(task: LoadedTask, mockScript: 'success' | 'failure'): MockDriver {
  return new MockDriver(mockScript === 'failure' ? task.failureScript : task.successScript)
}

/** The driver for one task in `run --mode live`, with the category's catalog model pinned. */
function liveDriverFor(task: LoadedTask): LiveDriver {
  return new LiveDriver({ model: routeFor(task.manifest.category).model })
}

/** Driver selection for one task in `run`. */
function driverFor(task: LoadedTask, mode: 'mock' | 'live', mockScript: 'success' | 'failure'): Driver {
  return mode === 'mock' ? mockDriverFor(task, mockScript) : liveDriverFor(task)
}

/**
 * Run the selected tasks and write the scorecard plus the per-task results
 * JSONL next to it. With `--mock-script failure` (mock mode) every task is
 * driven by its near-miss script instead: execution succeeds and most checks
 * fail — that is the degraded run's point, and it feeds the regression alarm.
 * @param invocation - the parsed `run` invocation.
 * @param io - output streams.
 * @returns the process exit code, reflecting execution rather than the pass
 * rate: 0 when every task executed to completion (check failures included —
 * the scorecard owns those and `alarm` judges them), 1 when any task's driver
 * failed to complete.
 */
async function runRun(invocation: Extract<CliInvocation, { command: 'run' }>, io: CliIo): Promise<number> {
  const tasks = requireTasks(loadTasks(invocation.tasksRoot, invocation.selection, warnTo(io)), invocation.selection)
  const results = []
  for (const task of tasks) {
    const result = await runTask(task, driverFor(task, invocation.mode, invocation.mockScript))
    io.stdout(`${result.passed ? 'PASS' : 'FAIL'} ${result.id} (${result.category})${result.error === undefined ? '' : ` — ${result.error}`}\n`)
    results.push(result)
  }
  const scorecard = buildScorecard(results, invocation.mode, suiteLabel(invocation.selection), new Date().toISOString())
  const jsonlPath = resultsPath(invocation.out)
  await writeFile(invocation.out, `${JSON.stringify(scorecard, null, 2)}\n`, 'utf8')
  await writeFile(jsonlPath, `${results.map(result => JSON.stringify(result)).join('\n')}\n`, 'utf8')
  io.stdout(`scorecard: ${invocation.out}\nresults:   ${jsonlPath}\n`)
  io.stdout(renderScorecard(scorecard))
  io.stdout('\n')
  return results.every(result => result.executed) ? 0 : 1
}

/**
 * Prove the selected tasks' verifiers both ways.
 * @param invocation - the parsed `canary` invocation.
 * @param io - output streams.
 * @returns 0 only when every task discriminates; 1 otherwise.
 */
async function runCanary(invocation: Extract<CliInvocation, { command: 'canary' }>, io: CliIo): Promise<number> {
  const tasks = requireTasks(loadTasks(invocation.tasksRoot, invocation.selection, warnTo(io)), invocation.selection)
  let discriminated = 0
  for (const task of tasks) {
    const verdict = await canaryTask(task, new MockDriver(task.successScript), new MockDriver(task.failureScript))
    if (verdict.discriminated) {
      discriminated += 1
      io.stdout(`OK   ${verdict.id}: success passes, failure fails\n`)
    } else {
      io.stderr(`BAD  ${verdict.id}: ${verdict.error}\n`)
    }
  }
  io.stdout(`canary: ${String(discriminated)}/${String(tasks.length)} tasks discriminate both ways\n`)
  return discriminated === tasks.length ? 0 : 1
}

/**
 * Compare two same-mode scorecards.
 * @param invocation - the parsed `alarm` invocation.
 * @param io - output streams.
 * @returns 1 on a regression; 0 when equal-or-better or on a mode mismatch.
 */
async function runAlarm(invocation: Extract<CliInvocation, { command: 'alarm' }>, io: CliIo): Promise<number> {
  const baseline = validateScorecard(await readScorecard(invocation.baseline), invocation.baseline)
  const current = validateScorecard(await readScorecard(invocation.current), invocation.current)
  if (invocation.budget) {
    const budgetVerdict = compareBudget(baseline, current, invocation.tolerance)
    for (const note of budgetVerdict.notes) io.stdout(`note: ${note}\n`)
    if (budgetVerdict.status === 'not-comparable') {
      io.stdout('budget: no usage data to compare; exiting 0\n')
      return 0
    }
    if (budgetVerdict.status === 'regression') {
      io.stderr(`budget: EXCEEDED — regressed categories: ${budgetVerdict.categoryRegressions.join(', ')}\n`)
      return 1
    }
    io.stdout(`budget: within tolerance (+${(invocation.tolerance * 100).toFixed(1)}%)\n`)
    return 0
  }
  const verdict = compareScorecards(baseline, current)
  for (const note of verdict.notes) io.stdout(`note: ${note}\n`)
  if (verdict.status === 'mode-mismatch') {
    io.stdout('alarm: modes differ; exiting 0 with no comparison\n')
    return 0
  }
  if (verdict.status === 'regression') {
    io.stderr(`alarm: REGRESSION — overall pass rate ${String(baseline.passRate)} -> ${String(current.passRate)}`
      + `${verdict.categoryRegressions.length === 0 ? '' : `; regressed categories: ${verdict.categoryRegressions.join(', ')}`}\n`)
    return 1
  }
  io.stdout(`alarm: no regression (pass rate ${String(baseline.passRate)} -> ${String(current.passRate)})\n`)
  return 0
}

/** Read a scorecard file; a missing or unparsable file is a usage error. */
async function readScorecard(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch (error: unknown) {
    throw new CliUsageError(`cannot read scorecard ${JSON.stringify(path)}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** The per-task results JSONL path for a scorecard output path. */
function resultsPath(outPath: string): string {
  return outPath.endsWith('.json') ? `${outPath.slice(0, -'.json'.length)}.results.jsonl` : `${outPath}.results.jsonl`
}

/**
 * Render a scorecard.
 * @param invocation - the parsed `report` invocation.
 * @param io - output streams.
 * @returns always 0; an unreadable scorecard is a usage error.
 */
async function runReport(invocation: Extract<CliInvocation, { command: 'report' }>, io: CliIo): Promise<number> {
  const scorecard = validateScorecard(await readScorecard(invocation.scorecardPath), invocation.scorecardPath)
  io.stdout(`${renderScorecard(scorecard)}\n`)
  return 0
}

/**
 * Execute one parsed invocation.
 * @param invocation - the parsed invocation (see `parseArgs`).
 * @param io - output streams.
 * @returns the process exit code.
 */
export async function execute(invocation: CliInvocation, io: CliIo): Promise<number> {
  switch (invocation.command) {
    case 'run': return runRun(invocation, io)
    case 'canary': return runCanary(invocation, io)
    case 'alarm': return runAlarm(invocation, io)
    case 'report': return runReport(invocation, io)
  }
}

/**
 * Parse and execute in one step; the bin entry's whole job.
 * @param argv - arguments after the program name.
 * @param io - output streams.
 * @returns the process exit code; usage errors exit 2 with the message on stderr.
 */
export async function main(argv: readonly string[], io: CliIo): Promise<number> {
  let invocation: CliInvocation
  try {
    invocation = parseArgs(argv)
  } catch (error: unknown) {
    io.stderr(`xlaunch-evals: ${error instanceof Error ? error.message : String(error)}\n`)
    return 2
  }
  try {
    return await execute(invocation, io)
  } catch (error: unknown) {
    io.stderr(`xlaunch-evals: ${error instanceof Error ? error.message : String(error)}\n`)
    return 2
  }
}
