/**
 * The transport helpers every adapter shares: sentinel handling and malformed
 * lines in the server-sent-event decoder, the retry delay a header carries,
 * and the route-table metadata methods' contract for absent routes.
 */

import { describe, expect, it } from 'vitest'
import { codeForStatus, providerInfoFor, readRefusalDetail, retryAfterHeaderMs, routeRetryPolicy } from '../src/adapter-transport.ts'
import { readSseEvents } from '../src/adapter-transport.ts'

/** Collect every payload a literal stream body decodes to. */
async function decoded(body: string, options?: Parameters<typeof readSseEvents>[1]): Promise<unknown[]> {
  const stream = new Response(body).body as ReadableStream<Uint8Array>
  const payloads: unknown[] = []
  for await (const payload of readSseEvents(stream, options)) payloads.push(payload)
  return payloads
}

describe('readSseEvents', () => {
  it('decodes data lines, skips unparseable ones, and ignores every other line', async () => {
    const payloads = await decoded([
      ': keep-alive',
      'event: chunk',
      'data: {"n":1}',
      'data: not json',
      '',
      'data: {"n":2}',
      '',
    ].join('\n'))
    expect(payloads).toEqual([{ n: 1 }, { n: 2 }])
  })

  it('marks proper closure and stops at the sentinel when one is declared', async () => {
    const closed = { properly: false }
    const payloads = await decoded('data: {"n":1}\n\ndata: [DONE]\n\ndata: {"n":2}\n', { sentinel: '[DONE]', closed })
    expect(payloads).toEqual([{ n: 1 }])
    expect(closed.properly).toBe(true)
  })

  it('ends at the sentinel without a closure record when none was supplied', async () => {
    const payloads = await decoded('data: {"n":1}\n\ndata: [DONE]\n\ndata: {"n":2}\n', { sentinel: '[DONE]' })
    expect(payloads).toEqual([{ n: 1 }])
  })

  it('reads a body with no sentinel to its end', async () => {
    expect(await decoded('data: {"n":1}\n\ndata: {"n":2}\n')).toEqual([{ n: 1 }, { n: 2 }])
  })
})

describe('retryAfterHeaderMs', () => {
  const responseWith = (header: string | null): Response => new Response(null, { headers: header === null ? {} : { 'retry-after': header } })

  it('reads seconds, HTTP dates, and nothing', () => {
    expect(retryAfterHeaderMs(responseWith('30'))).toBe(30_000)
    expect(retryAfterHeaderMs(responseWith(new Date(Date.now() + 60_000).toUTCString()))).toBeGreaterThan(0)
    expect(retryAfterHeaderMs(responseWith(null))).toBeUndefined()
  })

  it('treats zero seconds and a stale date as no request at all', () => {
    expect(retryAfterHeaderMs(responseWith('0'))).toBeUndefined()
    expect(retryAfterHeaderMs(responseWith(new Date(Date.now() - 60_000).toUTCString()))).toBeUndefined()
  })
})

describe('codeForStatus', () => {
  it('keeps each status family on its own code', () => {
    expect(codeForStatus(401)).toBe('AUTHENTICATION')
    expect(codeForStatus(403)).toBe('AUTHENTICATION')
    expect(codeForStatus(429)).toBe('RATE_LIMIT')
    expect(codeForStatus(500)).toBe('SERVER')
    expect(codeForStatus(529)).toBe('SERVER')
    expect(codeForStatus(400)).toBe('PROVIDER')
  })
})

describe('readRefusalDetail', () => {
  it('reports a missing body and bounds a present one', async () => {
    expect(await readRefusalDetail(new Response(null, { status: 500 }))).toBe('no response body')
    expect(await readRefusalDetail(new Response('x'.repeat(3000)))).toBe('x'.repeat(2000))
  })
})

describe('route metadata helpers', () => {
  it('fall back to the route id and the registry defaults for absent routes', () => {
    expect(providerInfoFor({ displayName: 'Named' }, 'p')).toEqual({ id: 'p', name: 'Named' })
    expect(providerInfoFor({ displayName: '' }, 'p')).toEqual({ id: 'p', name: 'p' })
    expect(providerInfoFor(undefined, 'p')).toEqual({ id: 'p', name: 'p' })
    expect(routeRetryPolicy(undefined, 'p.retryPolicy')).toBeUndefined()
    expect(routeRetryPolicy({ retryPolicy: { mode: 'always' } }, 'p.retryPolicy')).toMatchObject({ mode: 'always' })
  })
})
