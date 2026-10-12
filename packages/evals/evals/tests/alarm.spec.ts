/**
 * Alarm semantics: fires on an overall or per-category regression beyond the
 * epsilon, on a baseline category that stopped running, or on a shrunk
 * suite; stays quiet when equal or better; and treats a mode mismatch as
 * informational (exit 0, no comparison).
 */

import { describe, expect, it } from 'vitest'
import { compareScorecards, REGRESSION_EPSILON } from '../src/alarm.ts'
import type { Scorecard } from '../src/types.ts'

function card(overrides: Partial<Scorecard> & { mode?: 'mock' | 'live' }): Scorecard {
  return {
    mode: 'mock',
    suite: 'all',
    passed: 1,
    failed: 0,
    total: 1,
    passRate: 1,
    byCategory: { 'file-edit': { passed: 1, failed: 0, total: 1 } },
    generatedAt: '2026-10-12T00:00:00.000Z',
    ...overrides,
  }
}

describe('compareScorecards', () => {
  it('stays quiet on identical scorecards', () => {
    const verdict = compareScorecards(card({}), card({}))
    expect(verdict.status).toBe('pass')
    expect(verdict.categoryRegressions).toEqual([])
    expect(verdict.notes).toEqual([])
  })

  it('fires on an overall pass-rate regression', () => {
    const verdict = compareScorecards(
      card({ passRate: 1, passed: 2, total: 2, byCategory: { 'file-edit': { passed: 2, failed: 0, total: 2 } } }),
      card({ passRate: 0.5, passed: 1, total: 2, byCategory: { 'file-edit': { passed: 1, failed: 1, total: 2 } } }),
    )
    expect(verdict.status).toBe('regression')
    expect(verdict.notes.some(note => note.includes('overall pass rate'))).toBe(true)
  })

  it('fires on a per-category regression even when the overall rate holds', () => {
    const baseline = card({
      passRate: 0.5,
      passed: 2,
      total: 4,
      byCategory: {
        'file-edit': { passed: 1, failed: 1, total: 2 },
        refactoring: { passed: 1, failed: 1, total: 2 },
      },
    })
    const current = card({
      passRate: 0.5,
      passed: 2,
      total: 4,
      byCategory: {
        'file-edit': { passed: 0, failed: 2, total: 2 },
        refactoring: { passed: 2, failed: 0, total: 2 },
      },
    })
    const verdict = compareScorecards(baseline, current)
    expect(verdict.status).toBe('regression')
    expect(verdict.categoryRegressions).toEqual(['file-edit'])
  })

  it('tolerates float noise within the epsilon', () => {
    const baseline = card({ passRate: 2 / 3, passed: 2, total: 3 })
    const current = card({ passRate: 2 / 3 - REGRESSION_EPSILON / 2, passed: 2, total: 3 })
    expect(compareScorecards(baseline, current).status).toBe('pass')
  })

  it('passes on improvement and notes it', () => {
    const verdict = compareScorecards(
      card({ passRate: 0.5, passed: 1, total: 2 }),
      card({ passRate: 1, passed: 2, total: 2 }),
    )
    expect(verdict.status).toBe('pass')
    expect(verdict.notes.some(note => note.includes('improved'))).toBe(true)
  })

  it('treats a mode mismatch as informational with no regression', () => {
    const verdict = compareScorecards(
      card({ mode: 'mock', passRate: 1 }),
      card({ mode: 'live', passRate: 0 }),
    )
    expect(verdict.status).toBe('mode-mismatch')
    expect(verdict.categoryRegressions).toEqual([])
    expect(verdict.notes[0]).toContain('not comparable')
  })

  it('fires when a baseline category stops running and notes new ones', () => {
    const verdict = compareScorecards(
      card({ byCategory: { 'file-edit': { passed: 1, failed: 0, total: 1 }, debugging: { passed: 1, failed: 0, total: 1 } } }),
      card({ byCategory: { 'file-edit': { passed: 1, failed: 0, total: 1 }, refactoring: { passed: 1, failed: 0, total: 1 } } }),
    )
    expect(verdict.status).toBe('regression')
    expect(verdict.categoryRegressions).toEqual(['debugging'])
    expect(verdict.notes.some(note => note.includes('stopped running'))).toBe(true)
    expect(verdict.notes.some(note => note.includes('new in the current scorecard'))).toBe(true)
  })

  it('fires when the suite shrinks even at an unchanged pass rate', () => {
    const verdict = compareScorecards(
      card({ passRate: 1, passed: 2, total: 2 }),
      card({ passRate: 1, passed: 1, total: 1 }),
    )
    expect(verdict.status).toBe('regression')
    expect(verdict.notes.some(note => note.includes('suite shrank'))).toBe(true)
  })

  it('stays quiet when the suite grows', () => {
    const verdict = compareScorecards(
      card({ passRate: 1, passed: 1, total: 1 }),
      card({ passRate: 1, passed: 2, total: 2 }),
    )
    expect(verdict.status).toBe('pass')
  })
})
