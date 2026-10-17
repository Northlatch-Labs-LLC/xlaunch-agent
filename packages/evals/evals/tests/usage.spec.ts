import { describe, expect, it } from 'vitest'
import { BUDGET_TOLERANCE_DEFAULT, compareBudget, meanBillableTokensPerRun } from '../src/alarm.ts'

import { buildScorecard } from '../src/scorer.ts'
import { priceUsage, runUsageFromEvents, ZERO_USAGE } from '../src/usage.ts'
import type { CategoryUsage, Scorecard, TaskResult } from '../src/types.ts'

/**
 * Phase-A token accounting: provider-usage extraction from session events,
 * scorecard aggregation into per-category token sums, and the budget gate
 * that fails when a category's mean billable tokens per run exceed its
 * recorded baseline beyond the tolerance.
 */

/** One assistant/message event carrying a usage record. */
function usageEvent(usage: {
  inputTokens: number
  outputTokens: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
}): { type: string; data: unknown } {
  return { type: 'assistant/message', data: { turn: 0, step: 0, message: {}, stream: [], usage } }
}

/** Compact CategoryUsage literal: input/output/cacheRead/cacheWrite/count. */
function catUsage(i: number, o: number, cr: number, cw: number, runs: number): Record<string, number> {
  return { inputTokens: i, outputTokens: o, cacheReadTokens: cr, cacheWriteTokens: cw, runsCounted: runs }
}

const PRICES = {
  'model-a': { inputPerMTok: 3, outputPerMTok: 15, cacheReadPerMTok: 0.3, cacheWritePerMTok: 3.75 },
}

function resultWith(
  id: string,
  category: string,
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number } | undefined,
): TaskResult {
  return {
    id,
    category,
    executed: true,
    passed: true,
    ...(usage === undefined ? {} : {
      usage: {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens ?? 0,
        cacheWriteTokens: usage.cacheWriteTokens ?? 0,
      },
    }),
  }
}

function scorecardWithUsage(byCategory: Record<string, CategoryUsage>): Scorecard {
  return {
    mode: 'live',
    suite: 'all',
    passed: 1,
    failed: 0,
    total: 1,
    passRate: 1,
    byCategory: { probe: { passed: 1, failed: 0, total: 1 } },
    usageByCategory: byCategory,
    generatedAt: '2026-10-17T00:00:00Z',
  }
}

describe('runUsageFromEvents', () => {
  it('sums usage across assistant events and splits cache traffic', () => {
    const usage = runUsageFromEvents([
      usageEvent({ inputTokens: 100, outputTokens: 20, cacheReadTokens: 500, cacheWriteTokens: 40 }),
      { type: 'step/start', data: { turn: 0, step: 1 } },
      usageEvent({ inputTokens: 30, outputTokens: 10 }),
    ])
    expect(usage).toEqual({ inputTokens: 130, outputTokens: 30, cacheReadTokens: 500, cacheWriteTokens: 40 })
  })

  it('ignores malformed usage records and non-assistant events', () => {
    const usage = runUsageFromEvents([
      { type: 'assistant/message', data: { usage: { inputTokens: 'many' } } },
      { type: 'assistant/message', data: {} },
      { type: 'step/end', data: {} },
    ])
    expect(usage).toEqual({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
  })

  it('returns the all-zero row when no events report usage', () => {
    expect(runUsageFromEvents([])).toEqual(ZERO_USAGE)
  })
})

describe('priceUsage', () => {
  it('prices known models with cache tiers applied', () => {
    const usd = priceUsage(
      { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 2_000_000, cacheWriteTokens: 0 },
      'model-a',
      PRICES,
    )
    // 1M input @$3 + 0.1M output @$15 + 2M cache-read @$0.30
    expect(usd).toBeCloseTo(3 + 1.5 + 0.6, 6)
  })

  it('returns undefined for unknown models rather than inventing a price', () => {
    expect(priceUsage(ZERO_USAGE, 'unknown-model', PRICES)).toBeUndefined()
    expect(priceUsage(ZERO_USAGE, undefined, PRICES)).toBeUndefined()
  })
})

describe('buildScorecard usage aggregation', () => {
  it('aggregates per-category sums with run counts, omits the field when nothing reported', () => {
    const withUsage = buildScorecard(
      [
        resultWith('t1', 'probe', { inputTokens: 100, outputTokens: 50 }),
        resultWith('t2', 'probe', { inputTokens: 200, outputTokens: 70 }),
      ],
      'live',
      'all',
      '2026-10-17T00:00:00Z',
    )
    expect(withUsage.usageByCategory?.probe).toEqual(catUsage(300, 120, 0, 0, 2))

    const withoutUsage = buildScorecard(
      [resultWith('t1', 'probe', undefined)],
      'mock',
      'all',
      '2026-10-17T00:00:00Z',
    )
    expect(withoutUsage.usageByCategory).toBeUndefined()
  })
})

describe('compareBudget — the cost regression gate', () => {
  const TOLERANCE = BUDGET_TOLERANCE_DEFAULT

  it('fails a category whose mean billable tokens per run exceeds baseline beyond tolerance', () => {
    const baseline = scorecardWithUsage({ probe: catUsage(1000, 500, 0, 0, 10) } as never)
    // +20% mean billable tokens: 180/run vs baseline 150/run, tolerance 10%
    const current = scorecardWithUsage({ probe: catUsage(1200, 600, 0, 0, 10) } as never)
    const verdict = compareBudget(baseline, current, TOLERANCE)
    expect(verdict.status).toBe('regression')
    expect(verdict.categoryRegressions).toEqual(['probe'])
  })

  it('passes within tolerance and excludes cache traffic from the billable figure', () => {
    const baseline = scorecardWithUsage({ probe: catUsage(1000, 500, 100_000, 0, 10) } as never)
    // Billable unchanged (150/run); cache-read traffic doubled — must NOT trip the gate.
    const current = scorecardWithUsage({ probe: catUsage(1000, 500, 200_000, 0, 10) } as never)
    const verdict = compareBudget(baseline, current, TOLERANCE)
    expect(verdict.status).toBe('pass')
  })

  it('is not-comparable when neither side carries usage, exiting 0', () => {
    const bare: Scorecard = { mode: 'mock', suite: 'all', passed: 1, failed: 0, total: 1, passRate: 1, byCategory: {}, generatedAt: 'x' }
    const verdict = compareBudget(bare, bare, TOLERANCE)
    expect(verdict.status).toBe('not-comparable')
  })

  it('notes one-sided categories without failing them', () => {
    const baseline = scorecardWithUsage({ probe: catUsage(100, 0, 0, 0, 1) } as never)
    const current = scorecardWithUsage({ other: catUsage(999, 0, 0, 0, 1) } as never)
    const verdict = compareBudget(baseline, current, TOLERANCE)
    expect(verdict.status).toBe('pass')
    expect(verdict.notes.some(note => note.includes('one side only'))).toBe(true)
  })

  it('meanBillableTokensPerRun is per-counted-run', () => {
    expect(meanBillableTokensPerRun({ inputTokens: 900, outputTokens: 300, runsCounted: 3 })).toBe(400)
    expect(meanBillableTokensPerRun(undefined)).toBeUndefined()
  })
})
