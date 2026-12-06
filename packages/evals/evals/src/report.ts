/**
 * Human-readable scorecard rendering for the `report` command.
 * @module @xlaunch/evals/report
 */

import type { Scorecard } from './types.ts'

/**
 * Render one scorecard as aligned plain text.
 * @param scorecard - the scorecard to render.
 * @returns the rendered lines joined with newlines (no trailing newline).
 */
export function renderScorecard(scorecard: Scorecard): string {
  const rate = `${(scorecard.passRate * 100).toFixed(1)}%`
  const lines = [
    'xlaunch-evals scorecard',
    `mode:        ${scorecard.mode}`,
    `suite:       ${scorecard.suite}`,
    `passed:      ${String(scorecard.passed)}/${String(scorecard.total)} (${rate})`,
    `generatedAt: ${scorecard.generatedAt}`,
  ]
  const categories = Object.entries(scorecard.byCategory).sort(([a], [b]) => a.localeCompare(b))
  if (categories.length > 0) {
    lines.push('byCategory:')
    const width = Math.max(...categories.map(([category]) => category.length))
    for (const [category, tally] of categories) {
      const categoryRate = tally.total === 0 ? '100.0%' : `${((tally.passed / tally.total) * 100).toFixed(1)}%`
      lines.push(`  ${category.padEnd(width)}  ${String(tally.passed)}/${String(tally.total)} (${categoryRate})`)
    }
  }
  const usage = scorecard.usageByCategory
  if (usage !== undefined && Object.keys(usage).length > 0) {
    lines.push('usageByCategory (provider-reported tokens; input excludes cache reads):')
    const width = Math.max(...Object.keys(usage).map(category => category.length))
    for (const [category, tally] of Object.entries(usage).sort(([a], [b]) => a.localeCompare(b))) {
      const billable = tally.inputTokens + tally.outputTokens
      const perRun = tally.runsCounted === 0 ? 0 : billable / tally.runsCounted
      const inputTotal = tally.inputTokens + tally.cacheReadTokens
      const hitRatio = inputTotal === 0 ? undefined : tally.cacheReadTokens / inputTotal
      lines.push(
        `  ${category.padEnd(width)}  input ${String(tally.inputTokens)}  output ${String(tally.outputTokens)}`
        + `  cache-read ${String(tally.cacheReadTokens)}  cache-write ${String(tally.cacheWriteTokens)}`
        + `  billable/run ${perRun.toFixed(0)} (${String(tally.runsCounted)} runs)`
        + `  cache-hit ${hitRatio === undefined ? 'n/a' : `${(hitRatio * 100).toFixed(1)}%`}`,
      )
    }
  }
  return lines.join('\n')
}
