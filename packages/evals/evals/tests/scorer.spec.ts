/**
 * Scorecard aggregation: per-category tallies, pass-rate math, the empty
 * suite convention, and the per-task result rows feeding it.
 */

import { describe, expect, it } from 'vitest'
import { buildScorecard } from '../src/scorer.ts'
import type { TaskResult } from '../src/types.ts'

const AT = '2026-10-12T00:00:00.000Z'

function result(id: string, category: string, passed: boolean): TaskResult {
  return { id, category, passed, executed: true }
}

describe('buildScorecard', () => {
  it('aggregates totals and per-category tallies', () => {
    const card = buildScorecard([
      result('a', 'file-edit', true),
      result('b', 'file-edit', false),
      result('c', 'git-operation', true),
    ], 'mock', 'all', AT)
    expect(card.mode).toBe('mock')
    expect(card.suite).toBe('all')
    expect(card.passed).toBe(2)
    expect(card.failed).toBe(1)
    expect(card.total).toBe(3)
    expect(card.passRate).toBeCloseTo(2 / 3)
    expect(card.byCategory['file-edit']).toEqual({ passed: 1, failed: 1, total: 2 })
    expect(card.byCategory['git-operation']).toEqual({ passed: 1, failed: 0, total: 1 })
    expect(card.generatedAt).toBe(AT)
  })

  it('returns passRate 1 for an empty suite', () => {
    const card = buildScorecard([], 'live', 'all', AT)
    expect(card.total).toBe(0)
    expect(card.passRate).toBe(1)
    expect(card.byCategory).toEqual({})
  })

  it('labels a task-selected suite', () => {
    const card = buildScorecard([result('a', 'debugging', true)], 'mock', 'task/a', AT)
    expect(card.suite).toBe('task/a')
  })
})
