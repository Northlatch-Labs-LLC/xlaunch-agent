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
  return lines.join('\n')
}
