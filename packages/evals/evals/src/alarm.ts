/**
 * Scorecard regression comparison. Same-mode scorecards compare strictly:
 * the alarm fires when the overall pass rate or any category regresses
 * beyond a small epsilon, when a baseline category stops running, or when
 * the suite shrinks — a dropped task never ran, so a smaller suite is not a
 * passing one. Different modes are not comparable — the verdict is
 * informational and the process exits 0.
 * @module @xlaunch/evals/alarm
 */

import type { Scorecard } from './types.ts'

/** Float slack under which two pass rates count as equal. */
export const REGRESSION_EPSILON = 1e-9

/** What the alarm decided. */
export type AlarmStatus = 'pass' | 'regression' | 'mode-mismatch'

/** The comparison outcome, with every reason worth reporting. */
export interface AlarmVerdict {
  /** `regression` exits nonzero; `pass` and `mode-mismatch` exit 0. */
  readonly status: AlarmStatus
  /** Categories that regressed beyond the epsilon or stopped running (empty unless status is `regression`). */
  readonly categoryRegressions: readonly string[]
  /** Human-readable notes: informational context, always printed. */
  readonly notes: readonly string[]
}

/**
 * True when `current` is meaningfully below `baseline` for a passed/total pair.
 * @param baselinePassed - baseline passes.
 * @param baselineTotal - baseline total.
 * @param currentPassed - current passes.
 * @param currentTotal - current total.
 * @returns whether the current rate is below the baseline rate beyond the epsilon.
 */
function rateRegressed(baselinePassed: number, baselineTotal: number, currentPassed: number, currentTotal: number): boolean {
  const baselineRate = baselineTotal === 0 ? 1 : baselinePassed / baselineTotal
  const currentRate = currentTotal === 0 ? 1 : currentPassed / currentTotal
  return currentRate < baselineRate - REGRESSION_EPSILON
}

/**
 * Compare a current scorecard against a same-mode baseline.
 * @param baseline - the scorecard to protect.
 * @param current - the scorecard just produced.
 * @returns the verdict: `regression` when the overall rate or any shared
 * category regressed, a baseline category stopped running, or the suite
 * shrank; `mode-mismatch` when the modes differ (no comparison); `pass`
 * when equal or better.
 */
export function compareScorecards(baseline: Scorecard, current: Scorecard): AlarmVerdict {
  if (baseline.mode !== current.mode) {
    return {
      status: 'mode-mismatch',
      categoryRegressions: [],
      notes: [
        `baseline mode ${JSON.stringify(baseline.mode)} differs from current mode ${JSON.stringify(current.mode)}; scorecards are not comparable and no regression is asserted`,
      ],
    }
  }
  const notes: string[] = []
  const categoryRegressions: string[] = []
  for (const [category, before] of Object.entries(baseline.byCategory)) {
    const after = current.byCategory[category]
    if (after === undefined) {
      categoryRegressions.push(category)
      notes.push(`category ${JSON.stringify(category)} stopped running: absent from the current scorecard`)
      continue
    }
    if (rateRegressed(before.passed, before.total, after.passed, after.total)) {
      categoryRegressions.push(category)
    }
  }
  for (const category of Object.keys(current.byCategory)) {
    if (baseline.byCategory[category] === undefined) {
      notes.push(`category ${JSON.stringify(category)} is new in the current scorecard; it has no baseline to protect`)
    }
  }
  const overallRegressed = rateRegressed(baseline.passed, baseline.total, current.passed, current.total)
  if (overallRegressed) notes.unshift('overall pass rate regressed beyond the epsilon')
  const suiteShrank = current.total < baseline.total
  if (suiteShrank) {
    notes.unshift(`suite shrank: ${String(baseline.total)} -> ${String(current.total)} tasks; the dropped tasks never ran`)
  }
  if (overallRegressed || suiteShrank || categoryRegressions.length > 0) {
    return {
      status: 'regression',
      categoryRegressions: categoryRegressions.toSorted(),
      notes,
    }
  }
  if (current.passRate > baseline.passRate) {
    notes.push(`overall pass rate improved: ${String(baseline.passRate)} -> ${String(current.passRate)}`)
  }
  return { status: 'pass', categoryRegressions: [], notes }
}

/** Default mean-token budget tolerance: 10% over baseline fails the gate. */
export const BUDGET_TOLERANCE_DEFAULT = 0.10

/** What the token-budget comparison decided. */
export interface BudgetVerdict {
  /** `regression` exits nonzero; `pass` and `not-comparable` exit 0. */
  readonly status: 'pass' | 'regression' | 'not-comparable'
  /** Categories whose mean input+output tokens per counted run exceeded the baseline beyond the tolerance. */
  readonly categoryRegressions: readonly string[]
  /** Human-readable notes: informational context, always printed. */
  readonly notes: readonly string[]
}

/**
 * Mean input+output tokens per counted run for one category. Cache reads and
 * writes are excluded from the budget figure on purpose: cache traffic is
 * priced 10-40× below input, and its volume is a property of the provider's
 * counter behavior, not of the harness's spend. The gate protects the
 * uncontrollable currency: uncached tokens actually consumed per task.
 * @param usage - the category's aggregated usage (may be undefined).
 * @returns tokens per counted run; undefined when nothing was counted.
 */
export function meanBillableTokensPerRun(
  usage: { inputTokens: number; outputTokens: number; runsCounted: number } | undefined,
): number | undefined {
  if (usage === undefined || usage.runsCounted === 0) return undefined
  return (usage.inputTokens + usage.outputTokens) / usage.runsCounted
}

/**
 * Compare current per-category token budgets against a baseline: a category
 * whose mean billable tokens per run exceeds the baseline mean by more than
 * `tolerance` regresses. Categories with no comparable data on either side
 * are noted, not failed — the budget gate only protects numbers that exist.
 * @param baseline - the scorecard to protect.
 * @param current - the scorecard just produced.
 * @param tolerance - fractional headroom over the baseline mean (default 0.10 = 10%).
 * @returns the verdict: `regression` when any shared category exceeds its
 * budget; `not-comparable` when neither card carries usage data; `pass`
 * otherwise.
 */
export function compareBudget(baseline: Scorecard, current: Scorecard, tolerance: number = BUDGET_TOLERANCE_DEFAULT): BudgetVerdict {
  const notes: string[] = []
  const categoryRegressions: string[] = []
  const baselineUsage = baseline.usageByCategory ?? {}
  const currentUsage = current.usageByCategory ?? {}
  if (Object.keys(baselineUsage).length === 0 && Object.keys(currentUsage).length === 0) {
    return {
      status: 'not-comparable',
      categoryRegressions: [],
      notes: ['neither scorecard carries usage data; the token budget gate has nothing to compare — run in a mode whose driver reports usage (live), or re-record the baseline'],
    }
  }
  for (const [category, before] of Object.entries(baselineUsage)) {
    const baselineMean = meanBillableTokensPerRun(before)
    const currentMean = meanBillableTokensPerRun(currentUsage[category])
    if (baselineMean === undefined || currentMean === undefined) {
      notes.push(`category ${JSON.stringify(category)} has usage on one side only; no budget comparison`)
      continue
    }
    if (currentMean > baselineMean * (1 + tolerance)) {
      categoryRegressions.push(category)
      const overPct = (((currentMean / baselineMean) - 1) * 100).toFixed(1)
      notes.push(
        `category ${JSON.stringify(category)} budget exceeded: ${currentMean.toFixed(0)}`
          + ` mean billable tokens/run vs baseline ${baselineMean.toFixed(0)}`
          + ` (+${overPct}% > +${(tolerance * 100).toFixed(1)}% tolerance)`,
      )
    } else {
      notes.push(`category ${JSON.stringify(category)} within budget: ${currentMean.toFixed(0)} vs baseline ${baselineMean.toFixed(0)} mean billable tokens/run`)
    }
  }
  for (const category of Object.keys(currentUsage)) {
    if (baselineUsage[category] === undefined) {
      notes.push(`category ${JSON.stringify(category)} has no baseline usage; re-record the baseline to protect it`)
    }
  }
  if (categoryRegressions.length > 0) {
    return { status: 'regression', categoryRegressions: categoryRegressions.toSorted(), notes }
  }
  return { status: 'pass', categoryRegressions: [], notes }
}
