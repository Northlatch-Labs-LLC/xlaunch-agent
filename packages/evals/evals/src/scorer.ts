/**
 * Scorecard aggregation: fold per-task results into the suite scorecard the
 * `run` command writes and the `alarm` command compares.
 * @module @xlaunch/evals/scorer
 */

import type { CategoryTally, CategoryUsage, RunUsage, Scorecard, TaskResult } from './types.ts'

/** One mutable per-category accumulator. */
interface MutableTally {
  passed: number
  failed: number
}

/** One mutable per-category usage accumulator. */
interface MutableUsage {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  runsCounted: number
}

/** The zero mutable usage accumulator. */
function emptyUsage(): MutableUsage {
  return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, runsCounted: 0 }
}

/** Add one run's usage into a mutable accumulator. */
function addUsage(into: MutableUsage, usage: RunUsage): void {
  into.inputTokens += usage.inputTokens
  into.outputTokens += usage.outputTokens
  into.cacheReadTokens += usage.cacheReadTokens
  into.cacheWriteTokens += usage.cacheWriteTokens
  into.runsCounted += 1
}

/**
 * Aggregate per-task results into a scorecard.
 * @param results - one row per task, in run order.
 * @param mode - driver mode the suite ran in.
 * @param suite - which selection ran: `all`, `batch/<N>`, or `task/<id>`.
 * @param generatedAt - ISO-8601 timestamp for the card.
 * @returns the aggregated scorecard; `passRate` is 1 for an empty suite.
 * `usageByCategory` is present when at least one result carried usage —
 * live runs always do (the driver sums provider-reported records), so its
 * absence on a live scorecard means usage extraction itself found nothing.
 */
export function buildScorecard(results: readonly TaskResult[], mode: Scorecard['mode'], suite: string, generatedAt: string): Scorecard {
  const byCategory: Record<string, MutableTally> = {}
  const usageByCategory: Record<string, MutableUsage> = {}
  let passed = 0
  let usageSeen = false
  for (const result of results) {
    const tally = byCategory[result.category] ?? { passed: 0, failed: 0 }
    if (result.passed) passed += 1
    tally.passed += result.passed ? 1 : 0
    tally.failed += result.passed ? 0 : 1
    byCategory[result.category] = tally
    if (result.usage !== undefined) {
      usageSeen = true
      const usage = usageByCategory[result.category] ?? emptyUsage()
      addUsage(usage, result.usage)
      usageByCategory[result.category] = usage
    }
  }
  const total = results.length
  const frozen: Record<string, CategoryTally> = {}
  for (const [category, tally] of Object.entries(byCategory)) {
    frozen[category] = { ...tally, total: tally.passed + tally.failed }
  }
  const frozenUsage: Record<string, CategoryUsage> = {}
  if (usageSeen) {
    for (const [category, usage] of Object.entries(usageByCategory)) {
      frozenUsage[category] = { ...usage }
    }
  }
  return {
    mode,
    suite,
    passed,
    failed: total - passed,
    total,
    passRate: total === 0 ? 1 : passed / total,
    byCategory: frozen,
    ...(usageSeen ? { usageByCategory: frozenUsage } : {}),
    generatedAt,
  }
}
