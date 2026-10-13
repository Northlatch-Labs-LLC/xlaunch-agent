/**
 * Scorecard aggregation: fold per-task results into the suite scorecard the
 * `run` command writes and the `alarm` command compares.
 * @module @xlaunch/evals/scorer
 */

import type { CategoryTally, Scorecard, TaskResult } from './types.ts'

/** One mutable per-category accumulator. */
interface MutableTally {
  passed: number
  failed: number
}

/**
 * Aggregate per-task results into a scorecard.
 * @param results - one row per task, in run order.
 * @param mode - driver mode the suite ran in.
 * @param suite - which selection ran: `all`, `batch/<N>`, or `task/<id>`.
 * @param generatedAt - ISO-8601 timestamp for the card.
 * @returns the aggregated scorecard; `passRate` is 1 for an empty suite.
 */
export function buildScorecard(results: readonly TaskResult[], mode: Scorecard['mode'], suite: string, generatedAt: string): Scorecard {
  const byCategory: Record<string, MutableTally> = {}
  let passed = 0
  for (const result of results) {
    const tally = byCategory[result.category] ?? { passed: 0, failed: 0 }
    if (result.passed) passed += 1
    tally.passed += result.passed ? 1 : 0
    tally.failed += result.passed ? 0 : 1
    byCategory[result.category] = tally
  }
  const total = results.length
  const frozen: Record<string, CategoryTally> = {}
  for (const [category, tally] of Object.entries(byCategory)) {
    frozen[category] = { ...tally, total: tally.passed + tally.failed }
  }
  return {
    mode,
    suite,
    passed,
    failed: total - passed,
    total,
    passRate: total === 0 ? 1 : passed / total,
    byCategory: frozen,
    generatedAt,
  }
}
