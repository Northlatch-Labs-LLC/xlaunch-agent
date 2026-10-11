/**
 * What one recorded server-sent-event transcript contributes to the harness
 * stream: parts accumulate into lazily opened blocks, usage arrives before
 * the terminal finish with the cached count subtracted from the prompt, and
 * every failure path — refusal status, in-band error chunk, blocked prompt,
 * truncated body — lands in the vocabulary the retry policy routes on.
 * Transcripts follow the Gemini generateContent streaming reference
 * (ai.google.dev/api/generate-content: GenerateContentResponse chunks under
 * `alt=sse`).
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
import { GeminiAdapter } from '../src/adapter.ts'
import { GEMINI_IMAGE_REQUEST_POLICY } from '../src/protocol.ts'
import type { GeminiRoute } from '../src/protocol.ts'

afterEach(() => { vi.unstubAllGlobals() })

const route: GeminiRoute = {
  baseURL: 'https://generativelanguage.test/v1beta',
  headers: {},
  timeoutMs: 5_000,
  models: [{ id: 'gemini-2.5-flash', maxTokens: 77 }],
}

const request = {
  provider: 'gemini-direct',
  model: 'gemini-2.5-flash',
  messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
} as unknown as GenerateOptions

/** A recorded plain-text answer whose cumulative usage carries cached prompt tokens. */
const TEXT_ANSWER = [
  'data: {"candidates":[{"content":{"parts":[{"text":"Hello"}],"role":"model"},"index":0}],"usageMetadata":{"promptTokenCount":50,"candidatesTokenCount":1,"totalTokenCount":51},"modelVersion":"gemini-2.5-flash"}',
  '',
  'data: {"candidates":[{"content":{"parts":[{"text":" there"}],"role":"model"},"finishReason":"STOP","index":0}],"usageMetadata":{"promptTokenCount":50,"candidatesTokenCount":42,"cachedContentTokenCount":34,"totalTokenCount":92},"modelVersion":"gemini-2.5-flash"}',
  '',
].join('\n')

/** A recorded answer with a complete function call and a text preamble. */
const TOOL_ANSWER = [
  'data: {"candidates":[{"content":{"parts":[{"text":"Checking."},{"functionCall":{"id":"call_abc","name":"get_weather","args":{"city":"Paris"}}}],"role":"model"}}]}',
  '',
  'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP","index":0}],"usageMetadata":{"promptTokenCount":9,"candidatesTokenCount":12,"totalTokenCount":21}}',
  '',
].join('\n')

/** A recorded signed function call: the part carries the reasoning-state signature beside the call. */
const SIGNED_TOOL_ANSWER = [
  'data: {"candidates":[{"content":{"parts":[{"functionCall":{"id":"call_sig","name":"get_weather","args":{"city":"Paris"}},"thoughtSignature":"sig-abc"}],"role":"model"}}]}',
  '',
  'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP","index":0}],"usageMetadata":{"promptTokenCount":9,"candidatesTokenCount":12,"totalTokenCount":21}}',
  '',
].join('\n')

/** A recorded thinking answer: thought parts first, then the answer text. */
const THINKING_ANSWER = [
  'data: {"candidates":[{"content":{"parts":[{"text":"Let me think.","thought":true}],"role":"model"}}]}',
  '',
  'data: {"candidates":[{"content":{"parts":[{"text":" More.","thought":true},{"text":"Answer."}],"role":"model"}}]}',
  '',
  'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":8,"candidatesTokenCount":3,"thoughtsTokenCount":7,"totalTokenCount":18}}',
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
  const adapter = new GeminiAdapter({
    route: () => route,
    resolveApiKey: () => Promise.resolve('key'),
    attachments: () => undefined,
  })
  const collected: StreamChunk[] = []
  for await (const chunk of adapter.stream(init.options ?? request)) collected.push(chunk)
  return collected
}

/** Run one request against a stubbed answer and collect the translated chunks. */
async function finishChunks(body: string, init: { status?: number; headers?: Record<string, string> } = {}): Promise<StreamChunk[]> {
  return await stream(body, init)
}

describe('a recorded text answer', () => {
  it('streams one text block, cached-subtracted usage before finish, and a clean stop', async () => {
    const chunks = await stream(TEXT_ANSWER)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'Hello' },
      { type: 'text-delta', index: 0, text: ' there' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Hello there' } },
      {
        type: 'usage',
        usage: {
          inputTokens: 16,
          outputTokens: 42,
          totalTokens: 92,
          cacheReadTokens: 34,
        },
      },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
  })

  it('posts to the streaming endpoint with the key and attribution headers', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new GeminiAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve('key'),
      attachments: () => undefined,
    })
    for await (const _chunk of adapter.stream(request)) { /* collected elsewhere */ }
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://generativelanguage.test/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse')
    const headers = init.headers as Record<string, string>
    expect(headers['x-goog-api-key']).toBe('key')
    expect(headers['content-type']).toBe('application/json')
    expect(headers['user-agent']).toMatch(/^xlaunch\//u)
  })

  it('carries the contents, system instruction, and generation config in the body', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new GeminiAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    const options = {
      provider: 'gemini-direct',
      model: 'gemini-2.5-flash',
      system: 'Be brief.',
      temperature: 0.5,
      stop: ['END'],
      tools: [{ name: 'get_weather', description: 'Reads the weather.', parameters: { type: 'object' } }],
      messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
    } as unknown as GenerateOptions
    for await (const _chunk of adapter.stream(options)) { /* the body is the assertion */ }
    const [, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
      systemInstruction: { parts: [{ text: 'Be brief.' }] },
      generationConfig: { maxOutputTokens: 77, temperature: 0.5, stopSequences: ['END'] },
      tools: [{ functionDeclarations: [{ name: 'get_weather', description: 'Reads the weather.', parametersJsonSchema: { type: 'object' } }] }],
    })
  })

  it('sends no key header when the route resolves no credential', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new GeminiAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    for await (const _chunk of adapter.stream(request)) { /* headers are the assertion */ }
    const [, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBeUndefined()
  })

  it('sends no key header for an empty credential either', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const adapter = new GeminiAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(''),
      attachments: () => undefined,
    })
    for await (const _chunk of adapter.stream(request)) { /* headers are the assertion */ }
    const [, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBeUndefined()
  })
})

describe('a recorded function-call answer', () => {
  it('emits the whole call as one delta and finishes as tool calls', async () => {
    const chunks = await stream(TOOL_ANSWER)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'Checking.' },
      { type: 'block-start', index: 1, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 1, id: 'call_abc' as ToolCallId, name: 'get_weather', argumentsDelta: '{"city":"Paris"}' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Checking.' } },
      {
        type: 'block-end',
        index: 1,
        block: { type: 'tool-call', id: 'call_abc' as ToolCallId, name: 'get_weather', arguments: '{"city":"Paris"}' },
      },
      { type: 'usage', usage: { inputTokens: 9, outputTokens: 12, totalTokens: 21 } },
      { type: 'finish', reason: { kind: 'tool-calls' } },
    ])
  })

  it('synthesizes the id of a call the model sent without one', async () => {
    const anonymous = [
      'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"ping","args":{"a":1}}}],"role":"model"}}]}',
      '',
      'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":4,"totalTokenCount":7}}',
      '',
    ].join('\n')
    const chunks = await stream(anonymous)
    expect(chunks.filter(chunk => chunk.type === 'block-end')).toEqual([
      { type: 'block-end', index: 0, block: { type: 'tool-call', id: 'gemini-fc-0' as ToolCallId, name: 'ping', arguments: '{"a":1}' } },
    ])
  })

  it('carries the part signature on the delta and the assembled call block', async () => {
    const chunks = await stream(SIGNED_TOOL_ANSWER)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'tool-call' },
      {
        type: 'tool-call-delta',
        index: 0,
        id: 'call_sig' as ToolCallId,
        name: 'get_weather',
        argumentsDelta: '{"city":"Paris"}',
        thoughtSignature: 'sig-abc',
      },
      {
        type: 'block-end',
        index: 0,
        block: {
          type: 'tool-call',
          id: 'call_sig' as ToolCallId,
          name: 'get_weather',
          arguments: '{"city":"Paris"}',
          thoughtSignature: 'sig-abc',
        },
      },
      { type: 'usage', usage: { inputTokens: 9, outputTokens: 12, totalTokens: 21 } },
      { type: 'finish', reason: { kind: 'tool-calls' } },
    ])
  })

  it('keeps a non-string signature off the call instead of forwarding it', async () => {
    const typed = [
      'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"ping","args":{}},"thoughtSignature":42}],"role":"model"}}]}',
      '',
      'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":2,"candidatesTokenCount":3,"totalTokenCount":5}}',
      '',
    ].join('\n')
    const chunks = await stream(typed)
    expect(chunks.filter(chunk => chunk.type === 'tool-call-delta')).toEqual([
      { type: 'tool-call-delta', index: 0, id: 'gemini-fc-0' as ToolCallId, name: 'ping', argumentsDelta: '{}' },
    ])
  })
})

describe('a recorded thinking answer', () => {
  it('streams thought parts as reasoning and counts thought tokens', async () => {
    const chunks = await stream(THINKING_ANSWER)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'reasoning' },
      { type: 'reasoning-delta', index: 0, text: 'Let me think.' },
      { type: 'reasoning-delta', index: 0, text: ' More.' },
      { type: 'block-start', index: 1, blockType: 'text' },
      { type: 'text-delta', index: 1, text: 'Answer.' },
      { type: 'block-end', index: 0, block: { type: 'reasoning', text: 'Let me think. More.' } },
      { type: 'block-end', index: 1, block: { type: 'text', text: 'Answer.' } },
      { type: 'usage', usage: { inputTokens: 8, outputTokens: 3, totalTokens: 18, reasoningTokens: 7 } },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
  })
})

describe('a refused request', () => {
  /** The refusal a stubbed status raises out of the adapter stream. */
  async function refusal(status: number, body: string, headers: Record<string, string> = {}): Promise<LlmError> {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(body, { status, headers }))))
    const adapter = new GeminiAdapter({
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
    const error = await refusal(429, JSON.stringify({ error: { code: 429, message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } }), { 'retry-after': '30' })
    expect(error.failure.code).toBe('RATE_LIMIT')
    expect(error.failure.status).toBe(429)
    expect(error.failure.providerRetryAfterMs).toBe(30_000)
    expect(error.message).toContain('gemini-direct returned 429:')
    expect(error.message).toContain('Quota exceeded')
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
    expect((await refusal(500, JSON.stringify({ error: { code: 500, message: 'Internal', status: 'INTERNAL' } }))).failure.code).toBe('SERVER')
    expect((await refusal(400, 'bad request')).failure.code).toBe('PROVIDER')
    expect((await refusal(400, 'bad request')).failure.status).toBe(400)
  })

  it('reports a response without a body stream', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))))
    const adapter = new GeminiAdapter({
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
  it('delivers an in-band error chunk after the blocks already read', async () => {
    const broken = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Partial"}],"role":"model"}}]}',
      '',
      'data: {"error":{"code":503,"message":"The model is overloaded","status":"UNAVAILABLE"}}',
      '',
    ].join('\n')
    const chunks = await finishChunks(broken)
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: 'gemini-direct streamed an error: The model is overloaded', code: 'SERVER' },
      },
    })
    expect(chunks.filter(chunk => chunk.type === 'block-end')).toEqual([
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Partial' } },
    ])
  })

  it('classifies an in-band quota error and keeps provider words when none are given', async () => {
    const limited = [
      'data: {"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}',
      '',
    ].join('\n')
    const chunks = await finishChunks(limited)
    expect(chunks.at(-1)).toMatchObject({
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { code: 'RATE_LIMIT', message: 'gemini-direct streamed an error: the provider reported a failure without a message' },
      },
    })
  })

  it('files the other in-band RPC statuses on their own codes', async () => {
    /** The failure code one in-band error status produces. */
    async function codeOf(errorValue: string): Promise<string> {
      const chunks = await finishChunks(`data: {"error":${errorValue}}\n\n`)
      const finish = chunks.at(-1)
      if (finish?.type !== 'finish') throw new Error('the stream did not finish')
      return finish.reason.kind === 'error' ? finish.reason.failure.code : 'not an error'
    }
    expect(await codeOf('{"code":401,"status":"UNAUTHENTICATED"}')).toBe('AUTHENTICATION')
    expect(await codeOf('{"code":403,"status":"PERMISSION_DENIED"}')).toBe('AUTHENTICATION')
    expect(await codeOf('{"code":500,"status":"INTERNAL"}')).toBe('SERVER')
    expect(await codeOf('{"code":504,"status":"DEADLINE_EXCEEDED"}')).toBe('SERVER')
    expect(await codeOf('{"code":400,"status":"INVALID_ARGUMENT"}')).toBe('PROVIDER')
    expect(await codeOf('{"code":400}')).toBe('PROVIDER')
    expect(await codeOf('"down"')).toBe('PROVIDER')
  })

  it('reports a body that stops without a finish reason as a transport fault', async () => {
    const truncated = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Half an"}],"role":"model"}}]}',
      '',
    ].join('\n')
    const chunks = await finishChunks(truncated)
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      reason: { kind: 'error', failure: { message: 'Stream ended without a stop reason', code: 'TRANSPORT' } },
    })
  })

  it('reports a completed response with no content as EMPTY_RESPONSE', async () => {
    const empty = [
      'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":2,"candidatesTokenCount":0,"totalTokenCount":2}}',
      '',
    ].join('\n')
    const chunks = await finishChunks(empty)
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: 'model returned a completed response with no content', code: 'EMPTY_RESPONSE' },
      },
    })
  })

  it('reports a blocked prompt as a provider failure, not a truncated stream', async () => {
    const blocked = [
      'data: {"promptFeedback":{"blockReason":"SAFETY"}}',
      '',
    ].join('\n')
    const chunks = await finishChunks(blocked)
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: 'gemini-direct blocked the prompt: SAFETY', code: 'PROVIDER' },
      },
    })
  })

  it('prefers an in-band error over a block reason when both arrive', async () => {
    const both = [
      'data: {"promptFeedback":{"blockReason":"SAFETY"},"error":{"code":500,"message":"Internal","status":"INTERNAL"}}',
      '',
    ].join('\n')
    const chunks = await finishChunks(both)
    expect(chunks.at(-1)).toMatchObject({
      type: 'finish',
      reason: { kind: 'error', failure: { code: 'SERVER' } },
    })
  })

  it('skips data lines that do not parse instead of failing the answer', async () => {
    const keepAlive = [
      ': keep-alive comment',
      'data: not json',
      '',
      'data: {"candidates":[{"content":{"parts":[{"text":"Still here"}],"role":"model"}}]}',
      '',
      'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":2,"candidatesTokenCount":3,"totalTokenCount":5}}',
      '',
    ].join('\n')
    const chunks = await finishChunks(keepAlive)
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
            'data: {"candidates":[{"content":{"parts":[{"text":"Kept"}],"role":"model"}}]}\n\n',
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
    const adapter = new GeminiAdapter({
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
    const adapter = new GeminiAdapter({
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
    const adapter = new GeminiAdapter({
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

describe('a stream of malformed and unknown chunks', () => {
  it('tolerates them and keeps the well-formed blocks', async () => {
    const messy = [
      'data: {}',
      '',
      'data: {"candidates":[]}',
      '',
      'data: {"candidates":[{"content":{"parts":[]},"finishReason":42,"finishMessage":"why"}]}',
      '',
      'data: {"promptFeedback":{"blockReason":42}}',
      '',
      'data: {"error":null}',
      '',
      'data: {"usageMetadata":{"promptTokenCount":"50","totalTokenCount":"92"}}',
      '',
      'data: {"candidates":[{"content":{"parts":[{"text":42},{"text":""},{"text":"Good","thought":"yes"},{"functionCall":{"args":{"a":1}}},{"functionCall":{"name":"late","args":[1]}},{"inlineData":{"mimeType":"image/png"}}],"role":"model"}}]}',
      '',
      'data: {"candidates":[{"finishReason":"STOP","index":1}]}',
      '',
      'data: {"candidates":[{"content":{"parts":[{"text":" tail"}],"role":"model"},"finishReason":"SAFETY"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":6,"cachedContentTokenCount":9,"totalTokenCount":11}}',
      '',
    ].join('\n')
    const chunks = await stream(messy)
    expect(chunks).toEqual([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'Good' },
      // A named call with malformed arguments still happened; it is kept with
      // empty arguments rather than dropped, a `thought` flag that is not
      // exactly true leaves the part ordinary text, and parts interleave in
      // arrival order even when they extend an earlier block.
      { type: 'block-start', index: 1, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 1, id: 'gemini-fc-0' as ToolCallId, name: 'late', argumentsDelta: '{}' },
      { type: 'text-delta', index: 0, text: ' tail' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Good tail' } },
      { type: 'block-end', index: 1, block: { type: 'tool-call', id: 'gemini-fc-0' as ToolCallId, name: 'late', arguments: '{}' } },
      // The cached count is clamped to the prompt it claims to be part of.
      { type: 'usage', usage: { inputTokens: 0, outputTokens: 6, totalTokens: 11, cacheReadTokens: 5 } },
      { type: 'finish', reason: { kind: 'tool-calls' } },
    ])
  })
})

describe('the remaining finish reasons', () => {
  it('maps MAX_TOKENS and the undocumented kinds', async () => {
    const answer = (finishReason: string): string => [
      'data: {"candidates":[{"content":{"parts":[{"text":"Cut"}],"role":"model"}}]}',
      '',
      `data: {"candidates":[{"content":{"parts":[]},"finishReason":"${finishReason}"}],"usageMetadata":{"promptTokenCount":1,"candidatesTokenCount":2,"totalTokenCount":3}}`,
      '',
    ].join('\n')
    expect((await stream(answer('MAX_TOKENS'))).at(-1)).toEqual({ type: 'finish', reason: { kind: 'max-tokens' } })
    expect((await stream(answer('RECITATION'))).at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect((await stream(answer('PROHIBITED_CONTENT'))).at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
  })
})

describe('usage seen only on the final chunk', () => {
  it('keeps the last cumulative counts and derives a total the endpoint omitted', async () => {
    const late = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Late usage"}],"role":"model"}}],"usageMetadata":{"promptTokenCount":5}}',
      '',
      'data: {"candidates":[{"content":{"parts":[]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":9,"thoughtsTokenCount":2}}',
      '',
    ].join('\n')
    const chunks = await stream(late)
    expect(chunks.filter(chunk => chunk.type === 'usage')).toEqual([{
      type: 'usage',
      usage: { inputTokens: 5, outputTokens: 9, totalTokens: 16, reasoningTokens: 2 },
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
    const adapter = new GeminiAdapter({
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
    const adapter = new GeminiAdapter({
      route: () => ({ ...route, displayName: '' }),
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(adapter.providerInfo('gemini-direct')).toEqual({ id: 'gemini-direct', name: 'gemini-direct' })
  })

  it('lists declared models with their defaulted modalities', async () => {
    const adapter = new GeminiAdapter({
      route: provider => provider === 'gemini-direct'
        ? { ...route, models: [{ id: 'gemini-2.5-flash', name: 'Flash', input: ['text'] }, { id: 'gemini-2.5-pro' }] }
        : provider === 'blank'
          ? (({ models: _models, ...blank }) => blank)(route)
          : undefined,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(await adapter.listModels('gemini-direct')).toEqual([
      {
        provider: 'gemini-direct',
        id: 'gemini-2.5-flash',
        name: 'Flash',
        inputModalities: ['text'],
      },
      {
        provider: 'gemini-direct',
        id: 'gemini-2.5-pro',
        name: 'gemini-2.5-pro',
        inputModalities: ['text', 'image'],
      },
    ])
    expect(await adapter.listModels('blank')).toEqual([])
    expect(() => adapter.listModels('missing-route'))
      .toThrow(expect.objectContaining({ code: 'INVALID_REQUEST' }))
  })

  it('resolves a declared model with defaults and an undeclared one by identity', async () => {
    const adapter = new GeminiAdapter({
      route: () => ({
        ...route,
        models: [
          { id: 'gemini-2.5-flash', maxTokens: 77, input: ['text'] },
          { id: 'gemini-2.5-pro', input: [] },
        ],
      }),
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(await adapter.resolveModel('gemini-direct', 'gemini-2.5-flash')).toEqual({
      provider: 'gemini-direct',
      id: 'gemini-2.5-flash',
      name: 'gemini-2.5-flash',
      inputModalities: ['text'],
      context: { contextWindow: 1_000_000 },
      defaultMaxTokens: 77,
    })
    // An empty declared list is the settings schema's spelling of absent.
    expect(await adapter.resolveModel('gemini-direct', 'gemini-2.5-pro')).toEqual({
      provider: 'gemini-direct',
      id: 'gemini-2.5-pro',
      name: 'gemini-2.5-pro',
      inputModalities: ['text', 'image'],
      context: { contextWindow: 1_000_000 },
      defaultMaxTokens: 8192,
    })
    expect(await adapter.resolveModel('gemini-direct', 'gemini-exp-next')).toEqual({
      provider: 'gemini-direct',
      id: 'gemini-exp-next',
      name: 'gemini-exp-next',
    })
  })

  it('describes routes by their display name and resolves their retry policy', () => {
    const named: GeminiRoute = { ...route, displayName: 'Gemini (direct)', retryPolicy: { mode: 'always' } }
    const adapter = new GeminiAdapter({
      route: provider => provider === 'gemini-direct' ? named : undefined,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    expect(adapter.providerInfo('gemini-direct')).toEqual({ id: 'gemini-direct', name: 'Gemini (direct)' })
    expect(adapter.providerInfo('blank').name).toBe('blank')
    expect(adapter.providerRetryPolicy('gemini-direct')).toMatchObject({ mode: 'always' })
    expect(adapter.providerRetryPolicy('blank')).toBeUndefined()
  })

  it('refuses to dispatch a route the configuration no longer declares', async () => {
    const adapter = new GeminiAdapter({
      route: () => undefined,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    await expect(async () => {
      for await (const _chunk of adapter.stream(request)) { /* nothing */ }
    }).rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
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

  it('reads the request version under the Gemini policy and sends it inline', async () => {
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
    const adapter = new GeminiAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => store,
    })
    const withImage = {
      provider: 'gemini-direct',
      model: 'gemini-2.5-flash',
      messages: [createUserMessage({ content: [{ type: 'image', attachment: ref }], source: { kind: 'user' } })],
    } as unknown as GenerateOptions
    for await (const _chunk of adapter.stream(withImage)) { /* the body is the assertion */ }
    expect(store.seenPolicy).toEqual(GEMINI_IMAGE_REQUEST_POLICY)
    const body = JSON.parse(bodies[0] ?? '{}') as { contents: unknown }
    expect(body.contents).toEqual([{
      role: 'user',
      parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.of(1, 2, 3).toString('base64') } }],
    }])
  })

  it('refuses an image when no attachment store is mounted', async () => {
    const adapter = new GeminiAdapter({
      route: () => route,
      resolveApiKey: () => Promise.resolve(undefined),
      attachments: () => undefined,
    })
    const withImage = {
      provider: 'gemini-direct',
      model: 'gemini-2.5-flash',
      messages: [createUserMessage({ content: [{ type: 'image', attachment: ref }], source: { kind: 'user' } })],
    } as unknown as GenerateOptions
    await expect(async () => {
      for await (const _chunk of adapter.stream(withImage)) { /* nothing */ }
    }).rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })
})
