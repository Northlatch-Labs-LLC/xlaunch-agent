/**
 * What a refused request carries into the retry policy: the code for its
 * status, and the delay the provider asked for. The Xlaunch Gateway benches
 * exhausted keys to a known time and says so in `retryAtMs`; the harness used
 * to file that as a generic provider fault and throw the time away, so a
 * person saw a raw error with no word on when to come back.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUserMessage, LlmError } from '@xlaunch/llm'
import type { GenerateOptions } from '@xlaunch/llm'
import { GatewayAdapter } from '../src/adapter.ts'
import type { ResolvedGatewayRoute } from '../src/config.ts'

afterEach(() => { vi.unstubAllGlobals() })

const route = {
  baseURL: 'https://gateway.test/v1',
  headers: {},
  timeoutMs: 5_000,
  models: [{ id: 'auto' }],
} as unknown as ResolvedGatewayRoute

const request = {
  provider: 'xlaunch',
  model: 'auto',
  messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
} as unknown as GenerateOptions

/** Run one request against a stubbed answer and return the failure it raises. */
async function refusal(status: number, body: string, headers: Record<string, string> = {}): Promise<LlmError> {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(body, { status, headers }))))
  const adapter = new GatewayAdapter({
    route: () => route,
    resolveApiKey: () => Promise.resolve('key'),
    attachments: () => undefined,
  })
  try {
    for await (const _chunk of adapter.stream(request)) { /* a refusal yields nothing */ }
  } catch (error) {
    if (error instanceof LlmError) return error
    throw error
  }
  throw new Error('the request was not refused')
}

describe('a refused request', () => {
  it('files a 429 as RATE_LIMIT and honours the gateway\'s retryAtMs', async () => {
    const retryAt = Date.now() + 90_000
    const body = JSON.stringify({ error: { message: 'All models rate-limited', type: 'rate_limit_error', retryAtMs: retryAt } })
    const error = await refusal(429, body, { 'retry-after': '90' })
    expect(error.failure.code).toBe('RATE_LIMIT')
    expect(error.failure.status).toBe(429)
    // The body's millisecond time wins over the header's rounded seconds.
    expect(error.failure.providerRetryAfterMs).toBeGreaterThan(85_000)
    expect(error.failure.providerRetryAfterMs).toBeLessThanOrEqual(90_000)
    // The person is told when, then given the provider's own words whole.
    expect(error.message).toMatch(/^xlaunch has no capacity until \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z \(about 90 s\); /u)
    expect(error.message).toContain('All models rate-limited')
  })

  it('reads a Retry-After header when the body names no time', async () => {
    const error = await refusal(429, JSON.stringify({ error: { message: 'slow down' } }), { 'retry-after': '30' })
    expect(error.failure.code).toBe('RATE_LIMIT')
    expect(error.failure.providerRetryAfterMs).toBe(30_000)
    expect(error.message).toContain('(about 30 s)')
  })

  it('says hours and minutes for a bench that lasts the day', async () => {
    const body = JSON.stringify({ error: { message: 'benched', retryAtMs: Date.now() + (5 * 60 + 21) * 60_000 } })
    const error = await refusal(429, body)
    expect(error.message).toContain('(about 5 h 21 min)')
  })

  it('treats a time already passed as no request, so the policy backs off itself', async () => {
    const error = await refusal(429, JSON.stringify({ error: { message: 'stale', retryAtMs: Date.now() - 1 } }))
    expect(error.failure.code).toBe('RATE_LIMIT')
    expect(error.failure.providerRetryAfterMs).toBeUndefined()
    expect(error.message).toMatch(/^xlaunch returned 429: /u)
  })

  it('keeps the other statuses on their own codes', async () => {
    expect((await refusal(503, 'upstream down')).failure.code).toBe('SERVER')
    expect((await refusal(401, 'bad key')).failure.code).toBe('AUTHENTICATION')
    expect((await refusal(403, 'forbidden')).failure.code).toBe('AUTHENTICATION')
    expect((await refusal(400, 'bad request')).failure.code).toBe('PROVIDER')
    expect((await refusal(400, 'bad request')).failure.status).toBe(400)
  })
})
