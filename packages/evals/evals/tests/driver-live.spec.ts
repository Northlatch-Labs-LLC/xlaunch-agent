/**
 * Live-driver accounting: turn-end reasons and the gateway-credential
 * preflight. A run whose turn did not end `completed` fails the driver with
 * the runtime's own failure message, so an errored turn can never masquerade
 * as a check failure against a pristine workspace; a run with no resolvable
 * credential fails before any child spawns.
 */

import { describe, expect, it } from 'vitest'
import { liveCredentialFailure, liveTurnFailure } from '../src/driver-live.ts'

interface EventSpec {
  readonly type: string
  readonly reason?: string
  readonly message?: string
  readonly step?: number
}

function events(specs: readonly EventSpec[]): { type: string; data: unknown }[] {
  return specs.map((spec) => {
    if (spec.type === 'step/start') return { type: spec.type, data: { step: spec.step } }
    if (spec.type === 'turn/end') {
      return {
        type: spec.type,
        data: spec.reason === 'error'
          ? { reason: { kind: 'error', error: { message: spec.message ?? 'model call failed' } } }
          : { reason: { kind: spec.reason } },
      }
    }
    return { type: spec.type, data: {} }
  })
}

describe('liveTurnFailure', () => {
  it('accepts a completed turn', () => {
    expect(liveTurnFailure(events([
      { type: 'turn/start' },
      { type: 'step/start', step: 1 },
      { type: 'turn/end', reason: 'completed' },
    ]))).toBeUndefined()
  })

  it('fails an error turn and carries the runtime failure message', () => {
    const failure = liveTurnFailure(events([
      { type: 'turn/start' },
      { type: 'step/start', step: 1 },
      { type: 'turn/end', reason: 'error', message: 'xlaunch returned 401: Invalid API key' },
    ]))
    expect(failure).toBe('live turn ended with reason "error": xlaunch returned 401: Invalid API key')
  })

  it('fails every non-completed turn-end reason', () => {
    for (const reason of ['aborted', 'blocked', 'max-tokens', 'interrupted']) {
      expect(liveTurnFailure(events([{ type: 'turn/end', reason }])))
        .toBe(`live turn ended with reason ${JSON.stringify(reason)}`)
    }
  })

  it('reads the LAST turn/end in a multi-turn activity', () => {
    const activity = events([
      { type: 'turn/end', reason: 'error', message: 'first attempt failed' },
      { type: 'turn/end', reason: 'completed' },
    ])
    expect(liveTurnFailure(activity)).toBeUndefined()
    expect(liveTurnFailure([...activity, ...events([{ type: 'turn/end', reason: 'error', message: 'relapse' }])]))
      .toBe('live turn ended with reason "error": relapse')
  })

  it('fails loud when the activity holds no turn end at all', () => {
    expect(liveTurnFailure(events([{ type: 'turn/start' }, { type: 'step/start', step: 1 }])))
      .toBe('live turn never ended: no turn/end event in the session activity')
    expect(liveTurnFailure([]))
      .toBe('live turn never ended: no turn/end event in the session activity')
  })

  it('treats a malformed turn-end envelope as a failure, never as success', () => {
    expect(liveTurnFailure([{ type: 'turn/end', data: null }]))
      .toBe('live turn ended with reason "unknown"')
    expect(liveTurnFailure([{ type: 'turn/end', data: { reason: { kind: 42 } } }]))
      .toBe('live turn ended with reason "unknown"')
  })
})

describe('liveCredentialFailure', () => {
  it('accepts a non-blank XLAUNCH_API_KEY', () => {
    expect(liveCredentialFailure({ XLAUNCH_API_KEY: 'sk-test' })).toBeUndefined()
    expect(liveCredentialFailure({ XLAUNCH_API_KEY: '  sk-test  ' })).toBeUndefined()
  })

  it('accepts a repointed gateway or a provisioned home without a key', () => {
    expect(liveCredentialFailure({ XLAUNCH_GATEWAY_URL: 'http://127.0.0.1:8931/v1' })).toBeUndefined()
    expect(liveCredentialFailure({}, { xlaunchHome: '/operator/home' })).toBeUndefined()
  })

  it('refuses the unresolvable combination with an actionable message', () => {
    const failure = liveCredentialFailure({})
    expect(failure).toContain('no resolvable gateway credential')
    expect(failure).toContain('XLAUNCH_API_KEY')
    expect(failure).toContain('XLAUNCH_GATEWAY_URL')
    expect(liveCredentialFailure({ XLAUNCH_API_KEY: '   ' })).toEqual(failure)
  })
})
