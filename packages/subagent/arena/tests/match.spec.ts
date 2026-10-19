/** Lifecycle specs over the pure Arena match model. */
import { describe, expect, it } from 'vitest'
import {
  advance, eliminate, judge, matchRecord, matchStats, startMatch, standings,
} from '../src/index.ts'

describe('arena match model', () => {
  it('starts every match with the full fixed roster at the angles phase', () => {
    const match = startMatch('m1', 'Ship a beta.5 that operators trust')
    expect(match.phase).toBe('angles')
    expect(match.roster.map(c => c.id)).toEqual(['contrarian', 'minimalist', 'maximalist', 'risk-first', 'budget'])
    expect(match.winner).toBeUndefined()
    expect(match.rounds).toEqual([])
  })

  it('refuses a match without a brief', () => {
    expect(() => startMatch('m1', '   ')).toThrow('non-empty brief')
  })

  it('folds a complete angles round into critique and keeps every submission', () => {
    const match = startMatch('m1', 'brief')
    const next = advance(match, {
      phase: 'angles',
      submissions: match.roster.map(c => ({ competitor: c.id, text: `angle from ${c.id}` })),
    })
    expect(next).not.toBe('match-complete')
    if (typeof next === 'string') throw new Error('expected a match')
    expect(next.phase).toBe('critique')
    expect(next.rounds).toHaveLength(1)
    expect(standings(next)[0]?.submissions.angles).toEqual(['angle from contrarian'])
  })

  it('refuses an incomplete round (missing or duplicated submissions)', () => {
    const match = startMatch('m1', 'brief')
    const incomplete = match.roster.slice(0, 4).map(c => ({ competitor: c.id, text: 'x' }))
    expect(advance(match, { phase: 'angles', submissions: incomplete })).toBe('empty-round')
    const first = match.roster[0]
    if (first === undefined) throw new Error('roster must not be empty')
    const duplicated = [...match.roster.slice(0, 4), first].map(c => ({ competitor: c.id, text: 'x' }))
    expect(advance(match, { phase: 'angles', submissions: duplicated })).toBe('empty-round')
  })

  it('refuses a round submitted for the wrong phase', () => {
    const match = startMatch('m1', 'brief')
    expect(advance(match, { phase: 'critique', submissions: [] })).toBe('phase-pending')
  })

  it('refuses a round with no live competitors instead of folding an empty round', () => {
    let match = startMatch('m1', 'brief', ['budget'])
    match = eliminate(match, 'budget')
    expect(advance(match, { phase: 'angles', submissions: [] })).toBe('empty-round')
  })

  it('eliminates a competitor and the next round no longer requires them', () => {
    let match = eliminate(startMatch('m1', 'brief'), 'maximalist')
    const four = advance(match, {
      phase: 'angles',
      submissions: match.roster
        .filter(c => c.id !== 'maximalist')
        .map(c => ({ competitor: c.id, text: 'angle' })),
    })
    if (typeof four === 'string') throw new Error(`expected a match, got ${four}`)
    match = four
    expect(match.eliminated.maximalist).toBe('angles')
    // Unknown and double elimination refuse.
    expect(() => eliminate(match, 'nobody')).toThrow('not on the roster')
    expect(() => eliminate(match, 'maximalist')).toThrow('already eliminated')
  })

  it('walks the whole pipeline: angles → critique → final → judged record', () => {
    let match = startMatch('m1', 'the brief')
    for (const phase of ['angles', 'critique'] as const) {
      const folded = advance(match, {
        phase,
        submissions: liveRoster(match).map(c => ({ competitor: c.id, text: `${phase} from ${c.id}` })),
      })
      if (typeof folded === 'string') throw new Error(`fold failed: ${folded}`)
      match = folded
    }
    const final = advance(match, {
      phase: 'final',
      submissions: liveRoster(match).map(c => ({ competitor: c.id, text: `plan from ${c.id}` })),
    })
    if (typeof final === 'string') throw new Error(`fold failed: ${final}`)
    match = final
    expect(match.phase).toBe('final')
    // Judging a non-live or unknown competitor refuses.
    expect(() => judge(match, 'nobody')).toThrow('not a live competitor')
    const closed = judge(match, 'risk-first')
    expect(closed.phase).toBe('done')
    expect(closed.winner).toBe('risk-first')
    // A closed match accepts no more rounds or kills.
    expect(advance(closed, { phase: 'final', submissions: [] })).toBe('match-complete')
    expect(() => eliminate(closed, 'budget')).toThrow('complete')
    // The record names the winner's plan and every refused angle.
    const record = matchRecord(closed)
    expect(record).toContain('**Winner:** risk-first')
    expect(record).toContain('plan from risk-first')
    expect(record).toContain('### Contrarian (contrarian)')
    expect(record).toContain('angles from contrarian')
  })

  it('judging before final refuses', () => {
    const match = startMatch('m1', 'brief')
    expect(() => judge(match, 'budget')).toThrow('waits for the final round')
  })

  it('starts a roster subset when personas are named, in roster order', () => {
    const match = startMatch('m1', 'brief', ['budget', 'contrarian'])
    expect(match.roster.map(c => c.id)).toEqual(['contrarian', 'budget'])
    expect(match.roster.every(c => c.label.length > 0)).toBe(true)
  })

  it('refuses an unknown persona instead of silently dropping it', () => {
    expect(() => startMatch('m1', 'brief', ['contrarian', 'sycophant' as never])).toThrow('not on the roster')
    expect(() => startMatch('m1', 'brief', [])).toThrow('non-empty roster')
  })

  it('records an honest stopReason with a submission and surfaces it in stats', () => {
    const match = startMatch('m1', 'brief')
    const withStop = advance(match, {
      phase: 'angles',
      submissions: match.roster.map(c => ({
        competitor: c.id,
        text: `angle from ${c.id}`,
        ...(c.id === 'budget' ? { stopReason: 'timed out' as const } : {}),
      })),
    })
    if (typeof withStop === 'string') throw new Error(`fold failed: ${withStop}`)
    const stats = matchStats(withStop)
    const budget = stats.find(s => s.competitor.id === 'budget')
    const contrarian = stats.find(s => s.competitor.id === 'contrarian')
    expect(budget?.stopReasons).toEqual(['timed out'])
    expect(budget?.rounds).toBe(1)
    expect(contrarian?.stopReasons).toEqual([])
    expect(contrarian?.rounds).toBe(1)
    expect(contrarian?.chars).toBe('angle from contrarian'.length)
  })

  it('stats tally chars and rounds across phases per competitor', () => {
    let match = startMatch('m1', 'brief')
    for (const phase of ['angles', 'critique'] as const) {
      const folded = advance(match, {
        phase,
        submissions: liveRoster(match).map(c => ({ competitor: c.id, text: `${phase} from ${c.id}` })),
      })
      if (typeof folded === 'string') throw new Error(`fold failed: ${folded}`)
      match = folded
    }
    const stats = matchStats(match)
    const contrarian = stats.find(s => s.competitor.id === 'contrarian')
    expect(contrarian?.rounds).toBe(2)
    expect(contrarian?.chars).toBe('angles from contrarian'.length + 'critique from contrarian'.length)
  })

  it('stamps the durable record as untrusted model output', () => {
    let match = startMatch('m1', 'the brief')
    for (const phase of ['angles', 'critique', 'final'] as const) {
      const folded = advance(match, {
        phase,
        submissions: liveRoster(match).map(c => ({ competitor: c.id, text: `${phase} from ${c.id}` })),
      })
      if (typeof folded === 'string') throw new Error(`fold failed: ${folded}`)
      match = folded
    }
    const record = matchRecord(judge(match, 'budget'))
    expect(record).toContain('Untrusted model output')
    expect(record).toContain('**Brief:** the brief')
  })
})

/** Live roster ids of a match. */
function liveRoster(match: ReturnType<typeof startMatch>): { id: string }[] {
  return match.roster.filter(c => match.eliminated[c.id] === undefined)
}
