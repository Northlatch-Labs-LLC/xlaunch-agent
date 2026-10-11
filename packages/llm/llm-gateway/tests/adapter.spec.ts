/**
 * The per-route protocol dispatch: a route declaring `api:
 * anthropic-messages` is translated by `@xlaunch/llm-anthropic` (Messages
 * endpoint, `x-api-key`, its defaults), a route declaring `openai-chat` keeps
 * the chat completions wire, and a section that equips an anthropic route
 * with reasoning efforts is refused at load because the protocol carries no
 * effort field.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@xlaunch/cordis'
import LlmRuntime from '@xlaunch/llm'
import { createUserMessage } from '@xlaunch/llm'
import type { GenerateOptions, StreamChunk } from '@xlaunch/llm'
import * as LlmGateway from '../src/index.ts'
import type { GatewayConfigInput } from '../src/index.ts'

afterEach(() => { vi.unstubAllGlobals() })

/** A settings provider whose install-time validation matches the real one's contract. */
/** The validate hook is invoked by the injection fiber, so refusals are recorded here for observation. */
const refusals: unknown[] = []
const settingsStub = {
  installSection: (
    _owner: unknown,
    _ns: string,
    _schema: unknown,
    entry: unknown,
    hooks: { validate?: (value: unknown) => void; setSource: (source: () => unknown) => void; onChange: () => void },
  ): void => {
    try {
      hooks.validate?.(entry)
    } catch (error) {
      refusals.push(error)
    }
    hooks.setSource(() => entry)
    hooks.onChange()
  },
}

/** Mount the gateway plugin over a stubbed settings section and return its context. */
async function mount(config: Partial<GatewayConfigInput>): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  ctx.provide('settings', settingsStub as never)
  ctx.provide('credentials', { resolve: () => Promise.resolve({ value: 'key', source: 'env' }) } as never)
  await ctx.plugin(LlmGateway, config)
  return ctx
}

/** Stream one request through the mounted registry and return the chunks. */
async function streamThrough(ctx: Context, options: Partial<GenerateOptions>): Promise<StreamChunk[]> {
  const request: GenerateOptions = {
    provider: 'claude',
    model: 'claude-sonnet-4-5',
    messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
    ...options,
  }
  const chunks: StreamChunk[] = []
  for await (const chunk of ctx.llm.stream(request)) chunks.push(chunk)
  return chunks
}

/** A minimal recorded anthropic answer. */
const TEXT_ANSWER = [
  'event: message_start',
  'data: {"type":"message_start","message":{"id":"msg_01","role":"assistant","usage":{"input_tokens":2,"output_tokens":1}}}',
  '',
  'event: content_block_start',
  'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"From the Messages wire"}}',
  '',
  'event: content_block_stop',
  'data: {"type":"content_block_stop","index":0}',
  '',
  'event: message_delta',
  'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":4}}',
  '',
  'event: message_stop',
  'data: {"type":"message_stop"}',
  '',
].join('\n')

describe('per-route protocol dispatch', () => {
  it('serves an anthropic-messages route through the Messages wire', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(TEXT_ANSWER, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })))
    vi.stubGlobal('fetch', fetch)
    const ctx = await mount({
      providers: {
        claude: {
          api: 'anthropic-messages',
          baseURL: 'https://claude.test/v1',
          apiKeyEnv: 'XLAUNCH_API_KEY',
          models: [{ id: 'claude-sonnet-4-5' }],
        },
      },
    })
    const chunks = await streamThrough(ctx, {})
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(chunks.filter(chunk => chunk.type === 'text-delta')).toEqual([
      { type: 'text-delta', index: 0, text: 'From the Messages wire' },
    ])
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://claude.test/v1/messages')
    const headers = init.headers as Record<string, string>
    expect(headers['x-api-key']).toBe('key')
    expect(headers['anthropic-version']).toBe('2023-06-01')
    await ctx.fiber.dispose()
  })

  it('keeps an openai-chat route on the chat completions wire', async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(
      'data: {"choices":[{"delta":{"content":"From chat completions"}}]}\n\ndata: {"choices":[{"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":3,"total_tokens":4}}\n\ndata: [DONE]\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    )))
    vi.stubGlobal('fetch', fetch)
    const ctx = await mount({
      providers: {
        relay: {
          api: 'openai-chat',
          baseURL: 'https://relay.test/v1',
          apiKeyEnv: 'XLAUNCH_API_KEY',
          models: [{ id: 'relay-model', contextWindow: 131_072 }],
        },
      },
    })
    const chunks = await streamThrough(ctx, { provider: 'relay', model: 'relay-model' })
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://relay.test/v1/chat/completions')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer key')
    await ctx.fiber.dispose()
  })

  it('resolves an anthropic-route model under the Anthropic defaults', async () => {
    const ctx = await mount({
      providers: {
        claude: {
          api: 'anthropic-messages',
          baseURL: 'https://claude.test/v1',
          models: [{ id: 'claude-sonnet-4-5', maxTokens: 77 }],
        },
      },
    })
    const resolved = await ctx.llm.resolveModelInfo('claude', 'claude-sonnet-4-5')
    // The settings schema materializes an absent input array as empty; the
    // Anthropic metadata rules treat that as undeclared and apply the default.
    expect(resolved.inputModalities).toEqual(['text', 'image'])
    expect(resolved.context).toEqual({ contextWindow: 200_000 })
    expect(resolved.defaultMaxTokens).toBe(77)
    expect(resolved.reasoning).toBeUndefined()
    await ctx.fiber.dispose()
  })

  it('refuses reasoning efforts on an anthropic route at load', async () => {
    // The validate hook runs in the settings-injection fiber, which settles
    // after the plugin mount resolves; the stub records its refusal for this
    // assertion instead of letting the section install.
    mount({
      providers: {
        claude: {
          api: 'anthropic-messages',
          baseURL: 'https://claude.test/v1',
          models: [{ id: 'claude-sonnet-4-5', reasoningEfforts: { high: 'high' } }],
        },
      },
    }).catch(() => undefined)
    const deadline = Date.now() + 1_000
    while (refusals.length === 0 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5))
    expect(refusals[0]).toMatchObject({ code: 'INVALID_ADAPTER' })
  })
})
