/**
 * Live-driver accounting: turn-end reasons, the gateway-credential preflight,
 * and the temp-home credential seeding. A run whose turn did not end
 * `completed` fails the driver with the runtime's own failure message, so an
 * errored turn can never masquerade as a check failure against a pristine
 * workspace; a run with no resolvable credential fails before any child
 * spawns; a driver-owned home carries the default home's credential layers
 * as byte copies the child resolves like any harness launch.
 */

import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { liveCapacityRetryDelayMs, liveCredentialFailure, liveTurnFailure, seedLiveHomeCredentials } from '../src/driver-live.ts'

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function tempHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'evals-live-home-'))
  cleanups.push(() => rm(home, { recursive: true, force: true }))
  return home
}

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
  it('accepts a non-blank XLAUNCH_API_KEY', async () => {
    expect(await liveCredentialFailure({ XLAUNCH_API_KEY: 'sk-test' })).toBeUndefined()
    expect(await liveCredentialFailure({ XLAUNCH_API_KEY: '  sk-test  ' })).toBeUndefined()
  })

  it('accepts a repointed gateway or a provisioned home without a key', async () => {
    expect(await liveCredentialFailure({ XLAUNCH_GATEWAY_URL: 'http://127.0.0.1:8931/v1' })).toBeUndefined()
    expect(await liveCredentialFailure({}, { xlaunchHome: '/operator/home' })).toBeUndefined()
  })

  it('accepts a default home holding a credential store or a .env fallback', async () => {
    const withStore = await tempHome()
    await writeFile(join(withStore, '.credentials.yaml'), 'refs: {}\n')
    expect(await liveCredentialFailure({ XLAUNCH_HOME: withStore })).toBeUndefined()

    const withEnv = await tempHome()
    await writeFile(join(withEnv, '.env'), 'SOMETHING_ELSE=1\n')
    expect(await liveCredentialFailure({ XLAUNCH_HOME: withEnv })).toBeUndefined()
  })

  it('refuses the unresolvable combination with an actionable message naming the home', async () => {
    const emptyHome = await tempHome()
    const failure = await liveCredentialFailure({ XLAUNCH_HOME: emptyHome })
    expect(failure).toContain('no resolvable gateway credential')
    expect(failure).toContain('XLAUNCH_API_KEY')
    expect(failure).toContain('XLAUNCH_GATEWAY_URL')
    expect(failure).toContain(emptyHome)
    expect(await liveCredentialFailure({ XLAUNCH_API_KEY: '   ', XLAUNCH_HOME: emptyHome })).toEqual(failure)
  })
})

describe('liveCapacityRetryDelayMs', () => {
  const capacityMessage = (until: string): string =>
    `live turn ended with reason "error": xlaunch has no capacity until ${until} (about 60 s); xlaunch returned 502: <!DOCTYPE html>`
  const now = Date.parse('2026-10-13T01:00:00Z')

  it('honors a declared capacity window within the bound', () => {
    expect(liveCapacityRetryDelayMs(capacityMessage('2026-10-13T01:01:00Z'), 0, now)).toBe(60_000)
  })

  it('retries a window that already passed without waiting', () => {
    expect(liveCapacityRetryDelayMs(capacityMessage('2026-10-13T00:59:00Z'), 1, now)).toBe(0)
  })

  it('stops after the retry budget', () => {
    expect(liveCapacityRetryDelayMs(capacityMessage('2026-10-13T01:01:00Z'), 2, now)).toBeUndefined()
  })

  it('refuses windows longer than the honored bound', () => {
    expect(liveCapacityRetryDelayMs(capacityMessage('2026-10-13T01:30:00Z'), 0, now)).toBeUndefined()
  })

  it('never retries non-capacity failures', () => {
    expect(liveCapacityRetryDelayMs('live turn ended with reason "error": xlaunch returned 400: out_of_credits', 0, now)).toBeUndefined()
    expect(liveCapacityRetryDelayMs('live turn never ended: no turn/end event in the session activity', 0, now)).toBeUndefined()
    expect(liveCapacityRetryDelayMs('live turn ended with reason "error": has no capacity until not-a-time', 0, now)).toBeUndefined()
  })
})

describe('seedLiveHomeCredentials', () => {
  it('copies the default home store and .env as owner-only byte copies', async () => {
    const defaultHome = await tempHome()
    await writeFile(join(defaultHome, '.credentials.yaml'), 'refs:\n  XLAUNCH_API_KEY: sk-test\n')
    await writeFile(join(defaultHome, '.env'), 'XLAUNCH_API_KEY=sk-env\n')
    const home = await tempHome()

    await seedLiveHomeCredentials(home, { XLAUNCH_HOME: defaultHome })

    expect(await readFile(join(home, '.credentials.yaml'), 'utf8')).toBe('refs:\n  XLAUNCH_API_KEY: sk-test\n')
    expect(await readFile(join(home, '.env'), 'utf8')).toBe('XLAUNCH_API_KEY=sk-env\n')
    // POSIX modes are meaningful only off Windows: stat.mode there encodes
    // the read-only bit, not owner/group/other permission classes.
    if (process.platform !== 'win32') {
      expect((await stat(join(home, '.credentials.yaml'))).mode & 0o077).toBe(0)
      expect((await stat(join(home, '.env'))).mode & 0o077).toBe(0)
    }
  })

  it('tolerates a default home holding neither layer', async () => {
    const defaultHome = await tempHome()
    const home = await tempHome()
    await expect(seedLiveHomeCredentials(home, { XLAUNCH_HOME: defaultHome })).resolves.toBeUndefined()
  })
})
