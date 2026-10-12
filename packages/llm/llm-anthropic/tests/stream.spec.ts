/**
 * What one recorded server-sent-event transcript contributes to the harness
 * stream: blocks open with their provider announcements and close whole,
 * usage arrives before the terminal finish, and every failure path — refusal
 * status, in-band error event, truncated body — lands in the vocabulary the
 * retry policy routes on. Transcripts follow the Messages streaming reference
 * (docs.anthropic.com/en/api/messages-streaming).
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@xlaunch/cordis'
import AttachmentStore from '@xlaunch/attachment'
import type {
  ImageAttachmentRef, ImageRequestPolicy, RequestImageAttachment, SaveImageAttachment,
} from '@xlaunch/attachment'
import { AttachmentId, ImageVariantId } from '@xlaunch/attachment'
import { createUserMessage, LlmError } from '@xlaunch/llm'
import type { GenerateOptions, StreamChunk, ToolCallId } from '@xlaunch/llm'
import { AnthropicAdapter } from '../src/adapter.ts'
import { ANTHROPIC_IMAGE_REQUEST_POLICY } from '../src/protocol.ts'
import type { AnthropicRoute } from '../src/protocol.ts'

afterEach(() => { vi.unstubAllGlobals() })

const route: AnthropicRoute = {
  baseURL: 'https://api.anthropic.test/v1',
  headers: {},
  timeoutMs: 5_000,
  models: [{ id: 'claude-sonnet-4-5', maxTokens: 77 }],
}

const request = {
  provider: 'claude-direct',
  model: 'claude-sonnet-4-5',
  messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
} as unknown as GenerateOptions

/** A recorded plain-text answer with disjoint cached-input accounting. */
const TEXT_ANSWER = [
  'event: message_start',
  'data: {"type":"message_start","message":{"id":"msg_01","role":"assistant","usage":{"input_tokens":12,"output_tokens":1,"cache_read_input_tokens":34,"cache_creation_input_tokens":5}}}',
  '',
  'event: content_block_start',
  'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}',
  '',
  'event: ping',
  'data: {"type":"ping"}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" there"}}',
  '',
  'event: content_block_stop',
  'data: {"type":"content_block_stop","index":0}',
  '',
  'event: message_delta',
  'data: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":42}}',
  '',
  'event: message_stop',
  'data: {"type":"message_stop"}',
  '',
].join('\n')

/** A recorded tool-use answer streamed as partial JSON. */
const TOOL_ANSWER = [
  'event: message_start',
  'data: {"type":"message_start","message":{"id":"msg_02","role":"assistant","usage":{"input_tokens":9,"output_tokens":2}}}',
  '',
  'event: content_block_start',
  'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Checking."}}',
  '',
  'event: content_block_stop',
  'data: {"type":"content_block_stop","index":0}',
  '',
  'event: content_block_start',
  'data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_01A","name":"get_weather","input":{}}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"city\\":"}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"\\"Paris\\"}"}}',
  '',
  'event: content_block_stop',
  'data: {"type":"content_block_stop","index":1}',
  '',
  'event: message_delta',
  'data: {"type":"message_delta","delta":{"stop_reason":"tool_use","stop_sequence":null},"usage":{"output_tokens":57}}',
  '',
  'event: message_stop',
  'data: {"type":"message_stop"}',
  '',
].join('\n')

/** A recorded thinking answer whose signature attests content the harness never replays. */
const THINKING_ANSWER = [
  'event: message_start',
  'data: {"type":"message_start","message":{"id":"msg_03","role":"assistant","usage":{"input_tokens":8,"output_tokens":1}}}',
  '',
  'event: content_block_start',
  'data: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Let me think."}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":" More."}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig=="}}',
  '',
  'event: content_block_stop',
  'data: {"type":"content_block_stop","index":0}',
  '',
  'event: content_block_start',
  'data: {"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Answer."}}',
  '',
  'event: content_block_stop',
  'data: {"type":"content_block_stop","index":1}',
  '',
  'event: message_delta',
  'data: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":30}}',
  '',
  'event: message_stop',
  'data: {"type":"message_stop"}',
  '',
].join('\n')

/** An adapter over a stubbed fetch answer, collecting the translated chunks. */
async function stream(
  body: string,
  init: { status?: number; headers?: Record<string, string>; options?: GenerateOptions } = {},
): Promise<StreamChunk[]> {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(body, {
    status: init.status ?? 200,
    headers: { 'content-type': 'text/event-stream', ...init.headers },
  }))))
  const adapter = new AnthropicAdapter({
    route: () => route,
    resolveApiKey: () => Promise.resolve('key'),
    attachments: () => undefined,
  })
  const collected: StreamChunk[] = []
  for await (const chunk of adapter.stream(init.options ?? request)) collected.push(chunk)
  return collected
}

/** Run one request against a stubbed answer and return the failure it ends with. */
async function finishFailure(
  body: string,
  init: { status?: number; headers?: Record<string, string> } = {},
): Promise<StreamChunk[]> {
  return await stream(body, init)
}

describe('a recorded text answer', () => {
  it('streams one text block, disjoint usage before finish, and a clean stop', async () => {
    const chunks = await stream(TEXT_ANSWER)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'Hello' },
      { type: 'text-delta', index: 0, text: ' there' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Hello there' } },
      {
        type: 'usage',
        usage: {
          inputTokens: 12,
          outputTokens: 42,
          totalTokens: 12 + 42 + 34 + 5,
          cacheReadTokens: 34,
          cacheWriteTokens: 5,
        },
      },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
  })

  it('posts to the /messages endpoint with the version, key, and attribution headers', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve('key'),
      attachments: () => undefined,
    })
    for await (const _chunk of adapter.stream(request)) { /* collected elsewhere */ }
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.anthropic.test/v1/messages')
    const headers = init.headers as Record<string, string>
    expect(headers['anthropic-version']).toBe('2023-06-01')
    expect(headers['x-api-key']).toBe('key')
    expect(headers['content-type']).toBe('application/json')
    expect(headers['user-agent']).toMatch(/^xlaunch\//u)
  })

  it('carries the model, defaulted max_tokens, system, and messages in the body', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    const options = {
      provider: 'claude-direct',
      model: 'claude-sonnet-4-5',
      system: 'Be brief.',
      temperature: 0.5,
      stop: ['END'],
      tools: [{ name: 'get_weather', description: 'Reads the weather.', parameters: { type: 'object' } }],
      messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
    } as unknown as GenerateOptions
    for await (const _chunk of adapter.stream(options)) { /* the body is the assertion */ }
    const [, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'claude-sonnet-4-5',
      max_tokens: 77,
      stream: true,
      system: 'Be brief.',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      temperature: 0.5,
      stop_sequences: ['END'],
      tools: [{ name: 'get_weather', description: 'Reads the weather.', input_schema: { type: 'object' } }],
    })
  })

  it('sends no key header when the route resolves no credential', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    for await (const _chunk of adapter.stream(request)) { /* headers are the assertion */ }
    const [, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect((init.headers as Record<string, string>)['x-api-key']).toBeUndefined()
  })
})

describe('a recorded tool-use answer', () => {
  it('reassembles the partial JSON into one raw-string tool call', async () => {
    const chunks = await stream(TOOL_ANSWER)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'Checking.' },
      { type: 'block-start', index: 1, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 1, id: 'toolu_01A' as ToolCallId, name: 'get_weather', argumentsDelta: '{"city":' },
      { type: 'tool-call-delta', index: 1, id: 'toolu_01A' as ToolCallId, name: 'get_weather', argumentsDelta: '"Paris"}' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Checking.' } },
      {
        type: 'block-end',
        index: 1,
        block: { type: 'tool-call', id: 'toolu_01A' as ToolCallId, name: 'get_weather', arguments: '{"city":"Paris"}' },
      },
      { type: 'usage', usage: { inputTokens: 9, outputTokens: 57, totalTokens: 66 } },
      { type: 'finish', reason: { kind: 'tool-calls' } },
    ])
  })

  it('replays a tool_use announced with its whole input as one delta', async () => {
    const whole = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_04","role":"assistant","usage":{"input_tokens":3,"output_tokens":1}}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_01B","name":"ping","input":{"a":1}}}',
      '',
      'event: content_block_stop',
      'data: {"type":"content_block_stop","index":0}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":4}}',
      '',
      'event: message_stop',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')
    const chunks = await stream(whole)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 0, id: 'toolu_01B' as ToolCallId, name: 'ping', argumentsDelta: '{"a":1}' },
      {
        type: 'block-end',
        index: 0,
        block: { type: 'tool-call', id: 'toolu_01B' as ToolCallId, name: 'ping', arguments: '{"a":1}' },
      },
      { type: 'usage', usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7 } },
      { type: 'finish', reason: { kind: 'tool-calls' } },
    ])
  })
})

describe('a recorded thinking answer', () => {
  it('streams reasoning separately from text and drops the signature', async () => {
    const chunks = await stream(THINKING_ANSWER)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'reasoning' },
      { type: 'reasoning-delta', index: 0, text: 'Let me think.' },
      { type: 'reasoning-delta', index: 0, text: ' More.' },
      { type: 'block-start', index: 1, blockType: 'text' },
      { type: 'text-delta', index: 1, text: 'Answer.' },
      { type: 'block-end', index: 0, block: { type: 'reasoning', text: 'Let me think. More.' } },
      { type: 'block-end', index: 1, block: { type: 'text', text: 'Answer.' } },
      { type: 'usage', usage: { inputTokens: 8, outputTokens: 30, totalTokens: 38 } },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
  })
})

describe('a refused request', () => {
  /** The refusal a stubbed status raises out of the adapter stream. */
  async function refusal(status: number, body: string, headers: Record<string, string> = {}): Promise<LlmError> {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(body, { status, headers }))))
    const adapter = new AnthropicAdapter({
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

  it('files a 429 as RATE_LIMIT and carries the Retry-After delay', async () => {
    const error = await refusal(429, JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }), { 'retry-after': '30' })
    expect(error.failure.code).toBe('RATE_LIMIT')
    expect(error.failure.status).toBe(429)
    expect(error.failure.providerRetryAfterMs).toBe(30_000)
    expect(error.message).toContain('claude-direct returned 429:')
    expect(error.message).toContain('slow down')
    expect(error.message).toContain('(the provider asked to be retried after about 30 s)')
  })

  it('reads an HTTP-date Retry-After and drops a stale one', async () => {
    const soon = new Date(Date.now() + 60_000).toUTCString()
    const error = await refusal(429, '{}', { 'retry-after': soon })
    expect(error.failure.providerRetryAfterMs).toBeGreaterThan(0)
    const stale = await refusal(429, '{}', { 'retry-after': new Date(Date.now() - 60_000).toUTCString() })
    expect(stale.failure.providerRetryAfterMs).toBeUndefined()
    const zero = await refusal(429, '{}', { 'retry-after': '0' })
    expect(zero.failure.providerRetryAfterMs).toBeUndefined()
  })

  it('keeps the other statuses on their own codes', async () => {
    expect((await refusal(401, 'bad key')).failure.code).toBe('AUTHENTICATION')
    expect((await refusal(403, 'forbidden')).failure.code).toBe('AUTHENTICATION')
    expect((await refusal(529, '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}')).failure.code).toBe('SERVER')
    expect((await refusal(400, 'bad request')).failure.code).toBe('PROVIDER')
    expect((await refusal(400, 'bad request')).failure.status).toBe(400)
  })

  it('reports a response without a body stream', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))))
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve('key'),
      attachments: () => undefined,
    })
    await expect(async () => {
      for await (const _chunk of adapter.stream(request)) { /* nothing */ }
    }).rejects.toMatchObject({ failure: { code: 'PROVIDER', status: 200 } })
  })
})

describe('a stream that fails mid-answer', () => {
  it('delivers an in-band error event after the blocks already read', async () => {
    const broken = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_05","role":"assistant","usage":{"input_tokens":6,"output_tokens":1}}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Partial"}}',
      '',
      'event: error',
      'data: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
      '',
    ].join('\n')
    const chunks = await finishFailure(broken)
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: 'claude-direct streamed an error: Overloaded', code: 'SERVER' },
      },
    })
    expect(chunks.filter(chunk => chunk.type === 'block-end')).toEqual([
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Partial' } },
    ])
  })

  it('classifies an in-band rate limit and keeps the provider words when none are given', async () => {
    const limited = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_06","role":"assistant"}}',
      '',
      'event: error',
      'data: {"type":"error","error":{"type":"rate_limit_error"}}',
      '',
    ].join('\n')
    const chunks = await finishFailure(limited)
    expect(chunks.at(-1)).toMatchObject({
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { code: 'RATE_LIMIT', message: 'claude-direct streamed an error: the provider reported a failure without a message' },
      },
    })
  })

  it('reports a body that stops without a stop reason as a transport fault', async () => {
    const truncated = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_07","role":"assistant","usage":{"input_tokens":2,"output_tokens":1}}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Half an"}}',
      '',
    ].join('\n')
    const chunks = await finishFailure(truncated)
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      reason: { kind: 'error', failure: { message: 'Stream ended without a stop reason', code: 'TRANSPORT' } },
    })
  })

  it('reports a completed response with no content as EMPTY_RESPONSE', async () => {
    const empty = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_08","role":"assistant","usage":{"input_tokens":2,"output_tokens":1}}}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":1}}',
      '',
      'event: message_stop',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')
    const chunks = await finishFailure(empty)
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: 'model returned a completed response with no content', code: 'EMPTY_RESPONSE' },
      },
    })
  })

  it('skips data lines that do not parse instead of failing the answer', async () => {
    const keepAlive = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_09","role":"assistant","usage":{"input_tokens":2,"output_tokens":1}}}',
      '',
      ': keep-alive comment',
      'data: not json',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Still here"}}',
      '',
      'event: content_block_stop',
      'data: {"type":"content_block_stop","index":0}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{"stop_reason":"stop_sequence"},"usage":{"output_tokens":3}}',
      '',
      'event: message_stop',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')
    const chunks = await finishFailure(keepAlive)
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(chunks.filter(chunk => chunk.type === 'text-delta')).toEqual([
      { type: 'text-delta', index: 0, text: 'Still here' },
    ])
  })
})

describe('a transport that fails before or during the answer', () => {
  /** Build a stubbed fetch whose body errors after the caller hooks in. */
  function brokenStream(after?: () => void, preamble = true): Response {
    const encoder = new TextEncoder()
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        if (preamble) {
          controller.enqueue(encoder.encode(
            'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n'
            + 'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Kept"}}\n\n',
          ))
        }
        setTimeout(() => {
          after?.()
          controller.error(new TypeError('reset'))
        }, 10)
      },
    }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }

  /** Collect chunks until the stream throws, returning both. */
  async function streamUntilThrow(response: Response, options?: Partial<GenerateOptions>): Promise<{
    chunks: StreamChunk[]
    error: unknown
  }> {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response)))
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve('key'),
      attachments: () => undefined,
    })
    const chunks: StreamChunk[] = []
    let error: unknown
    try {
      for await (const chunk of adapter.stream({ ...request, ...options })) chunks.push(chunk)
    } catch (caught) {
      error = caught
    }
    return { chunks, error }
  }

  it('classifies a refused connection as a transport fault', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('fetch failed'))))
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve('key'),
      attachments: () => undefined,
    })
    await expect(async () => {
      for await (const _chunk of adapter.stream(request)) { /* nothing */ }
    }).rejects.toMatchObject({ failure: { code: 'TRANSPORT', message: 'Connection error: fetch failed' } })
  })

  it('classifies the route deadline as a timeout', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => {
        reject(new TypeError('terminated'))
      }, { once: true })
    })))
    const adapter = new AnthropicAdapter({
      route: () => ({ ...route, timeoutMs: 5 }),
      resolveApiKey: () => Promise.resolve('key'),
      attachments: () => undefined,
    })
    await expect(async () => {
      for await (const _chunk of adapter.stream(request)) { /* nothing */ }
    }).rejects.toMatchObject({ failure: { code: 'TIMEOUT' } })
  })

  it('passes a caller cancellation through unclassified', async () => {
    const controller = new AbortController()
    const { error } = await streamUntilThrow(brokenStream(() => {
      controller.abort()
    }), { signal: controller.signal })
    expect(error).toBeInstanceOf(TypeError)
    expect((error as TypeError).message).toBe('reset')
  })

  it('delivers a body fault in band after the blocks already read', async () => {
    const { chunks, error } = await streamUntilThrow(brokenStream())
    expect(error).toBeUndefined()
    expect(chunks.at(-1)).toMatchObject({
      type: 'finish',
      reason: { kind: 'error', failure: { code: 'TRANSPORT', message: 'Connection error: reset' } },
    })
    expect(chunks.filter(chunk => chunk.type === 'block-end')).toEqual([
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Kept' } },
    ])
  })
})

describe('a stream of malformed and unknown events', () => {
  it('tolerates them and keeps the well-formed blocks', async () => {
    const messy = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_10","role":"assistant"}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","content_block":null}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":3,"content_block":{"type":42,"text":""}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":"zero","content_block":{"type":"redacted_thinking","data":"x"}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","input":null}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":"zero","delta":{"type":"input_json_delta","partial_json":"{\\"a\\":1}"}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":42}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{}"}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":""}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","input":{"b":2}}}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{"stop_reason":42}}',
      '',
      'event: message_stop',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')
    const chunks = await stream(messy)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 0, id: 'toolu_0' as ToolCallId, argumentsDelta: '{}' },
      { type: 'block-start', index: 1, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 1, id: 'toolu_1' as ToolCallId, argumentsDelta: '{"b":2}' },
      { type: 'block-end', index: 0, block: { type: 'tool-call', id: 'toolu_0' as ToolCallId, name: '', arguments: '{}' } },
      { type: 'block-end', index: 1, block: { type: 'tool-call', id: 'toolu_1' as ToolCallId, name: '', arguments: '{"b":2}' } },
      { type: 'finish', reason: { kind: 'tool-calls' } },
    ])
  })
})

describe('the remaining stop reasons', () => {
  it('maps max_tokens and the undocumented kinds', async () => {
    const answer = (stopReason: string): string => [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_11","role":"assistant","usage":{"input_tokens":1,"output_tokens":1}}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Cut"}}',
      '',
      'event: content_block_stop',
      'data: {"type":"content_block_stop","index":0}',
      '',
      'event: message_delta',
      `data: {"type":"message_delta","delta":{"stop_reason":"${stopReason}"},"usage":{"output_tokens":2}}`,
      '',
      'event: message_stop',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')
    expect((await stream(answer('max_tokens'))).at(-1)).toEqual({ type: 'finish', reason: { kind: 'max-tokens' } })
    expect((await stream(answer('pause_turn'))).at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect((await stream(answer('refusal'))).at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
  })
})

describe('in-band error classification by provider error type', () => {
  /** The failure an in-band error event of one type produces. */
  async function errorOf(errorValue: string): Promise<string> {
    const events = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_12","role":"assistant"}}',
      '',
      'event: error',
      `data: {"type":"error","error":${errorValue}}`,
      '',
    ].join('\n')
    const chunks = await finishFailure(events)
    const finish = chunks.at(-1)
    if (finish?.type !== 'finish') throw new Error('the stream did not finish')
    return finish.reason.kind === 'error' ? finish.reason.failure.code : 'not an error'
  }

  it('files credential refusals, overload, and unknown types on their own codes', async () => {
    expect(await errorOf('{"type":"authentication_error"}')).toBe('AUTHENTICATION')
    expect(await errorOf('{"type":"billing_error"}')).toBe('AUTHENTICATION')
    expect(await errorOf('{"type":"api_error"}')).toBe('SERVER')
    expect(await errorOf('{"type":"some_future_error"}')).toBe('PROVIDER')
    expect(await errorOf('{}')).toBe('PROVIDER')
    expect(await errorOf('"down"')).toBe('PROVIDER')
  })
})

describe('usage seen only on message_delta', () => {
  it('merges the final counts over an absent message_start usage', async () => {
    const late = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_13","role":"assistant"}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Late usage"}}',
      '',
      'event: content_block_stop',
      'data: {"type":"content_block_stop","index":0}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{},"usage":{}}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":9,"cache_read_input_tokens":3}}',
      '',
      'event: message_stop',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')
    const chunks = await stream(late)
    expect(chunks.filter(chunk => chunk.type === 'usage')).toEqual([{
      type: 'usage',
      usage: { inputTokens: 0, outputTokens: 9, totalTokens: 12, cacheReadTokens: 3 },
    }])
  })

  it('merges partial message_start counts with successive message_delta counts', async () => {
    const partial = [
      'event: message_start',
      'data: {"type":"message_start","message":{"id":"msg_14","role":"assistant","usage":{"cache_creation_input_tokens":4}}}',
      '',
      'event: content_block_start',
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Split usage"}}',
      '',
      'event: content_block_stop',
      'data: {"type":"content_block_stop","index":0}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{},"usage":{"output_tokens":7}}',
      '',
      'event: message_delta',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":5,"cache_read_input_tokens":null,"cache_creation_input_tokens":2}}',
      '',
      'event: message_stop',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')
    const chunks = await stream(partial)
    expect(chunks.filter(chunk => chunk.type === 'usage')).toEqual([{
      type: 'usage',
      usage: { inputTokens: 5, outputTokens: 7, totalTokens: 14, cacheWriteTokens: 2 },
    }])
  })
})

describe('a dispatch over the remaining route and request shapes', () => {
  it('serves a route without extra headers for a caller carrying a signal', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new AnthropicAdapter({
      route: () => {
        const { headers: _headers, ...headerless } = route
        return headerless
      },
      resolveApiKey: () => Promise.resolve('key'),
      attachments: () => undefined,
    })
    const controller = new AbortController()
    const chunks: StreamChunk[] = []
    for await (const chunk of adapter.stream({ ...request, signal: controller.signal })) chunks.push(chunk)
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
  })
})

describe('adapter metadata', () => {
  it('falls back to the route id for a blank display name', () => {
    const adapter = new AnthropicAdapter({
      route: () => ({ ...route, displayName: '' }),
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(adapter.providerInfo('claude-direct')).toEqual({ id: 'claude-direct', name: 'claude-direct' })
  })

  it('refuses to dispatch a route the owner no longer declares', async () => {
    const adapter = new AnthropicAdapter({
      route: () => undefined,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    await expect(async () => {
      for await (const _chunk of adapter.stream(request)) { /* nothing */ }
    }).rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })

  it('lists declared models with their defaulted modalities', async () => {
    const { models: _omitted, ...routeWithoutModels } = route
    const adapter = new AnthropicAdapter({
      route: provider => provider === 'claude-direct'
        ? {
          ...route,
          models: [
            { id: 'claude-sonnet-4-5', name: 'Sonnet', input: ['text'] },
            { id: 'claude-haiku-4-5', input: [] },
            { id: 'claude-opus-4-6' },
          ],
        }
        : provider === 'blank'
          ? routeWithoutModels
          : undefined,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(await adapter.listModels('claude-direct')).toEqual([
      {
        provider: 'claude-direct',
        id: 'claude-sonnet-4-5',
        name: 'Sonnet',
        inputModalities: ['text'],
      },
      {
        provider: 'claude-direct',
        id: 'claude-haiku-4-5',
        name: 'claude-haiku-4-5',
        inputModalities: ['text', 'image'],
      },
      {
        provider: 'claude-direct',
        id: 'claude-opus-4-6',
        name: 'claude-opus-4-6',
        inputModalities: ['text', 'image'],
      },
    ])
    expect(await adapter.listModels('blank')).toEqual([])
    expect(() => adapter.listModels('missing-route'))
      .toThrow(expect.objectContaining({ code: 'INVALID_REQUEST' }))
  })

  it('resolves a declared model with defaults and an undeclared one by identity', async () => {
    const adapter = new AnthropicAdapter({
      route: () => ({
        ...route,
        models: [
          { id: 'claude-sonnet-4-5', maxTokens: 77, input: ['text'] },
          { id: 'claude-haiku-4-5', input: [] },
        ],
      }),
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(await adapter.resolveModel('claude-direct', 'claude-sonnet-4-5')).toEqual({
      provider: 'claude-direct',
      id: 'claude-sonnet-4-5',
      name: 'claude-sonnet-4-5',
      inputModalities: ['text'],
      context: { contextWindow: 200_000 },
      defaultMaxTokens: 77,
    })
    // An empty declared list is the settings schema's spelling of absent.
    expect(await adapter.resolveModel('claude-direct', 'claude-haiku-4-5')).toEqual({
      provider: 'claude-direct',
      id: 'claude-haiku-4-5',
      name: 'claude-haiku-4-5',
      inputModalities: ['text', 'image'],
      context: { contextWindow: 200_000 },
      defaultMaxTokens: 8192,
    })
    expect(await adapter.resolveModel('claude-direct', 'claude-opus-4-6')).toEqual({
      provider: 'claude-direct',
      id: 'claude-opus-4-6',
      name: 'claude-opus-4-6',
    })
  })

  it('describes routes by their display name and resolves their retry policy', () => {
    const named: AnthropicRoute = { ...route, displayName: 'Claude (direct)', retryPolicy: { mode: 'always' } }
    const adapter = new AnthropicAdapter({
      route: provider => provider === 'claude-direct' ? named : undefined,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(adapter.providerInfo('claude-direct')).toEqual({ id: 'claude-direct', name: 'Claude (direct)' })
    expect(adapter.providerInfo('blank').name).toBe('blank')
    expect(adapter.providerRetryPolicy('claude-direct')).toMatchObject({ mode: 'always' })
    expect(adapter.providerRetryPolicy('blank')).toBeUndefined()
  })
})

describe('an image-bearing request', () => {
  const ref: ImageAttachmentRef = {
    attachmentId: AttachmentId('sha256:0001'),
    mediaType: 'image/png',
    bytes: 3,
    width: 2,
    height: 2,
  }

  class StubStore extends AttachmentStore {
    readonly imageLimits = {
      maxImageBytes: 16,
      maxImagesPerMessage: 4,
      maxMessageImageBytes: 64,
      maxImagePixels: 16,
      maxImageDimension: 64,
      mediaTypes: ['image/png'] as const,
    }

    seenPolicy: ImageRequestPolicy | undefined

    override readImage(_ref: ImageAttachmentRef): Promise<never> {
      return Promise.reject(new Error('not used'))
    }

    override validateImage(_input: SaveImageAttachment): Promise<void> {
      return Promise.reject(new Error('not used'))
    }

    override saveImage(_input: SaveImageAttachment): Promise<never> {
      return Promise.reject(new Error('not used'))
    }

    override readImageRequest(ref: ImageAttachmentRef, policy: ImageRequestPolicy): Promise<RequestImageAttachment> {
      this.seenPolicy = policy
      return Promise.resolve({
        variantId: ImageVariantId('sha256:0001'),
        attachment: ref,
        data: Uint8Array.of(1, 2, 3),
        mediaType: 'image/png',
        bytes: 3,
        width: 2,
        height: 2,
        depth: 'uchar',
        space: 'srgb',
        hasAlpha: false,
      })
    }
  }

  it('reads the request version under the Anthropic policy and sends it inline', async () => {
    const bodies: string[] = []
    const fetch = vi.fn((_url: string, init: RequestInit) => {
      if (typeof init.body === 'string') bodies.push(init.body)
      return Promise.resolve(new Response(TEXT_ANSWER, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      }))
    })
    vi.stubGlobal('fetch', fetch)
    const store = new StubStore(new Context())
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => store,
    })
    const withImage = {
      provider: 'claude-direct',
      model: 'claude-sonnet-4-5',
      messages: [createUserMessage({ content: [{ type: 'image', attachment: ref }], source: { kind: 'user' } })],
    } as unknown as GenerateOptions
    for await (const _chunk of adapter.stream(withImage)) { /* the body is the assertion */ }
    expect(store.seenPolicy).toEqual(ANTHROPIC_IMAGE_REQUEST_POLICY)
    const body = JSON.parse(bodies[0] ?? '{}') as { messages: unknown }
    expect(body.messages).toEqual([{
      role: 'user',
      content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: Buffer.of(1, 2, 3).toString('base64') } }],
    }])
  })

  it('refuses an image when no attachment store is mounted', async () => {
    const adapter = new AnthropicAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    const withImage = {
      provider: 'claude-direct',
      model: 'claude-sonnet-4-5',
      messages: [createUserMessage({ content: [{ type: 'image', attachment: ref }], source: { kind: 'user' } })],
    } as unknown as GenerateOptions
    await expect(async () => {
      for await (const _chunk of adapter.stream(withImage)) { /* nothing */ }
    }).rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })
})
