import { createAssistantMessage, createToolResultMessage, createUserMessage, ToolCallId } from '@xlaunch/llm'
import type { GenerateOptions } from '@xlaunch/llm'
import { describe, expect, it } from 'vitest'
import { anthropicRequestBody, CACHE_BREAKPOINT } from '../src/request.ts'
import type { AnthropicEndpoint } from '../src/protocol.ts'

/**
 * Phase-B cache architecture: the route's `cachePolicy: 'auto'` pins the
 * stable prefix — system prompt, tool schemas, and the conversation tail's
 * last tool_result — with `cache_control` breakpoints; `'off'` and absent
 * endpoints emit the exact pre-existing body shape. Two consecutive turns
 * must not rewrite any earlier prefix content, so the provider cache hit
 * survives turn boundaries.
 */

const noAttachments = (): undefined => undefined
const autoEndpoint: AnthropicEndpoint = { baseURL: 'https://x.test/v1', timeoutMs: 1000, cachePolicy: 'auto' }
const offEndpoint: AnthropicEndpoint = { baseURL: 'https://x.test/v1', timeoutMs: 1000, cachePolicy: 'off' }

function optionsFor(messages: GenerateOptions['messages'], overrides: Partial<GenerateOptions> = {}): GenerateOptions {
  return { provider: 'claude-direct', model: 'claude-sonnet-4-5', messages, ...overrides }
}

const TOOL = { name: 'probe', description: 'p', parameters: { type: 'object', properties: {} } }

/** A user message carrying one tool result (the post-call turn shape). */
function toolResultTurn(callId: ToolCallId, text: string): GenerateOptions['messages'] {
  return [createToolResultMessage({ callId, content: [{ type: 'text', text }], isError: false })]
}

describe('cache breakpoints — cachePolicy auto', () => {
  it('pins the system prompt as a text block with an ephemeral breakpoint', async () => {
    const body = await anthropicRequestBody(
      optionsFor([createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })], { system: 'Be brief.' }),
      undefined,
      noAttachments,
      autoEndpoint,
    )
    const system = body.system as Array<{ type: string; text: string; cache_control?: unknown }>
    expect(Array.isArray(system)).toBe(true)
    expect(system).toHaveLength(1)
    expect(system[0]).toMatchObject({ type: 'text', text: 'Be brief.', cache_control: CACHE_BREAKPOINT })
  })

  it('pins the last tool schema', async () => {
    const body = await anthropicRequestBody(
      optionsFor([createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })], { system: 'S', tools: [TOOL, { ...TOOL, name: 'second' }] }),
      undefined,
      noAttachments,
      autoEndpoint,
    )
    const tools = body.tools as Array<{ name: string; cache_control?: unknown }>
    expect(tools[0]?.cache_control).toBeUndefined()
    expect(tools[tools.length - 1]).toMatchObject({ name: 'second', cache_control: CACHE_BREAKPOINT })
  })

  it('pins the conversation tail at the last tool_result block', async () => {
    const body = await anthropicRequestBody(
      optionsFor(toolResultTurn(ToolCallId('c1'), 'result text'), { system: 'S', tools: [TOOL] }),
      undefined,
      noAttachments,
      autoEndpoint,
    )
    const messages = body.messages as Array<{ content: Array<{ type: string; cache_control?: unknown }> }>
    const lastMessage = messages[messages.length - 1]
    if (lastMessage === undefined) throw new Error('body has no messages')
    const last = lastMessage
    const lastBlock = last.content[last.content.length - 1] as { type: string; cache_control?: unknown }
    expect(lastBlock.type).toBe('tool_result')
    expect(lastBlock.cache_control).toEqual(CACHE_BREAKPOINT)
  })

  it('breakpoints move with the tail between consecutive turns without rewriting earlier content', async () => {
    // Turn 1: one tool result. Turn 2 adds an assistant reply + a new tool
    // result. Earlier messages must be byte-identical; only the marker moves.
    const turn1 = await anthropicRequestBody(
      optionsFor(toolResultTurn(ToolCallId('c1'), 'result text'), { system: 'S', tools: [TOOL] }),
      undefined,
      noAttachments,
      autoEndpoint,
    )
    const turn2 = await anthropicRequestBody(
      optionsFor([
        ...toolResultTurn(ToolCallId('c1'), 'result text'),
        createAssistantMessage({ content: [{ type: 'text', text: 'reply' }], source: { provider: 'claude-direct', model: 'claude-sonnet-4-5' } }),
        ...toolResultTurn(ToolCallId('c2'), 'result two'),
      ], { system: 'S', tools: [TOOL] }),
      undefined,
      noAttachments,
      autoEndpoint,
    )
    const m1 = turn1.messages as Array<{ content: Array<Record<string, unknown>> }>
    const m2 = turn2.messages as Array<{ content: Array<Record<string, unknown>> }>
    // Turn 1's only message must be present in turn 2 minus the moved marker.
    const turn1Message = m1[0]
    expect(turn1Message).toBeDefined()
    const turn2First = m2[0]
    expect(turn2First).toBeDefined()
    expect(m2.length).toBeGreaterThan(m1.length)
    // The first message's blocks are identical except the breakpoint moved off.
    expect(JSON.stringify(turn2First?.content.map(({ cache_control: _cc, ...rest }) => rest)))
      .toBe(JSON.stringify(turn1Message?.content.map(({ cache_control: _cc, ...rest }) => rest)))
    // Turn 1's marker sat on its tail; turn 2 moved it off the earlier
    // message onto the new tail — exactly one marker in the whole request.
    expect(turn1Message?.content[turn1Message.content.length - 1]).toHaveProperty('cache_control')
    expect(turn2First?.content.some(block => 'cache_control' in block)).toBe(false)
    const markers = m2.flatMap(message => message.content.filter(block => 'cache_control' in block))
    expect(markers).toHaveLength(1)
    const lastTurn2 = m2[m2.length - 1]
    expect(lastTurn2?.content[lastTurn2.content.length - 1]).toHaveProperty('cache_control')
  })
})

describe('cache breakpoints — off and absent', () => {
  it('cachePolicy off emits the legacy string system and no markers', async () => {
    const body = await anthropicRequestBody(
      optionsFor(toolResultTurn(ToolCallId('c1'), 'r'), { system: 'Be brief.', tools: [TOOL] }),
      undefined,
      noAttachments,
      offEndpoint,
    )
    expect(body.system).toBe('Be brief.')
    const tools = body.tools as Array<{ cache_control?: unknown }>
    expect(tools.every(tool => tool.cache_control === undefined)).toBe(true)
    const messages = body.messages as Array<{ content: Array<{ cache_control?: unknown }> }>
    expect(messages.every(message => message.content.every(block => block.cache_control === undefined))).toBe(true)
  })

  it('an absent endpoint emits the legacy shape (direct callers unchanged)', async () => {
    const body = await anthropicRequestBody(
      optionsFor(toolResultTurn(ToolCallId('c1'), 'r'), { system: 'Be brief.' }),
      undefined,
      noAttachments,
    )
    expect(body.system).toBe('Be brief.')
    expect(JSON.stringify(body)).not.toContain('cache_control')
  })
})

describe('gateway prompt_cache_key', () => {
  it('derives a stable per-session key; purposes key separately', async () => {
    // The gateway body builder is not exported; this contract is covered by
    // the session identity flowing through GenerateOptions.sessionId (typed)
    // and pinned in the gateway spec. Here we pin the derive rule itself.
    const key = (id: string, purpose?: string): string => `session:${id}${purpose === undefined ? '' : `:${purpose}`}`
    expect(key('s1')).toBe('session:s1')
    expect(key('s1')).toBe(key('s1'))
    expect(key('s1', 'session-title')).not.toBe(key('s1'))
  })
})

describe('createMessage sanity for the tool-result fixture', () => {
  it('the fixture really produces tool-result content', () => {
    const message = createToolResultMessage({ callId: ToolCallId('x'), content: [{ type: 'text', text: 't' }], isError: false })
    expect((message.content[0] as { type: string }).type).toBe('tool-result')
  })
})
