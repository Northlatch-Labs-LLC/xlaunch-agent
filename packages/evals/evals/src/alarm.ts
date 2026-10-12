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
