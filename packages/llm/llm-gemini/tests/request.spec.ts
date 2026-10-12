/**
 * How one assembled harness request projects onto the generateContent body:
 * the system slot folds into the `systemInstruction` content, tool results
 * ride inside user contents as `functionResponse` parts named after their
 * call, assistant tool calls replay as `functionCall` parts with parsed
 * argument objects, and history that cannot be sent is refused or dropped by
 * rule rather than silently rewritten.
 */

import { describe, expect, it } from 'vitest'
import { AttachmentId } from '@xlaunch/attachment'
import { createAssistantMessage, createMessage, createToolResultMessage, createUserMessage, OMITTED_IMAGE_PLACEHOLDER } from '@xlaunch/llm'
import type { GenerateOptions, ToolCallId } from '@xlaunch/llm'
import { geminiRequestBody, geminiStreamUrl } from '../src/request.ts'
import { GEMINI_DEFAULT_MAX_TOKENS, GEMINI_SYNTHETIC_CALL_PREFIX } from '../src/protocol.ts'
import type { GeminiEndpoint, GeminiModelProfile } from '../src/protocol.ts'

const noAttachments = (): undefined => undefined

function optionsFor(messages: GenerateOptions['messages'], overrides: Partial<GenerateOptions> = {}): GenerateOptions {
  return {
    provider: 'gemini-direct',
    model: 'gemini-2.5-flash',
    messages,
    ...overrides,
  }
}

/** Build the body for one user text turn. */
async function bodyOf(overrides: Partial<GenerateOptions>): Promise<Record<string, unknown>> {
  const message = overrides.messages === undefined
    ? [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })]
    : []
  return await geminiRequestBody(optionsFor(message, overrides), undefined, noAttachments)
}

const endpoint: GeminiEndpoint = { baseURL: 'https://generativelanguage.test/v1beta', timeoutMs: 5_000 }

describe('the system instruction', () => {
  it('keeps the request system prompt as the system instruction', async () => {
    const body = await bodyOf({ system: 'Be brief.' })
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'Be brief.' }] })
  })

  it('folds system-role history into the system instruction in order, after the request prompt', async () => {
    const systemMessage = createMessage({
      role: 'system',
      content: [{ type: 'text', text: 'House rules.' }],
      source: { kind: 'plugin', plugin: 'fixture' },
    })
    const body = await bodyOf({
      system: 'Be brief.',
      messages: [systemMessage, createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
    })
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'Be brief.\n\nHouse rules.' }] })
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'hi' }] }])
  })

  it('leaves out a system-role message whose blocks carry no text', async () => {
    const silent = createMessage({
      role: 'system',
      content: [{ type: 'text', text: '' }],
      source: { kind: 'plugin', plugin: 'fixture' },
    })
    const body = await bodyOf({
      system: 'Be brief.',
      messages: [silent, createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
    })
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'Be brief.' }] })
  })

  it('omits the system instruction when nothing contributes one', async () => {
    const body = await bodyOf({})
    expect(body.systemInstruction).toBeUndefined()
  })
})

describe('content projection', () => {
  it('replays assistant text and a model-produced call id as one model turn', async () => {
    const assistant = createAssistantMessage({
      content: [
        { type: 'text', text: 'Calling.' },
        { type: 'tool-call', id: 'call_abc' as ToolCallId, name: 'get_weather', arguments: '{"city":"Paris"}' },
      ],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const body = await bodyOf({ messages: [assistant] })
    expect(body.contents).toEqual([{
      role: 'model',
      parts: [
        { text: 'Calling.' },
        { functionCall: { id: 'call_abc', name: 'get_weather', args: { city: 'Paris' } } },
      ],
    }])
  })

  it('replays a signed call with its signature across the turn, and an unsigned one without the field', async () => {
    const callId = 'call_sig' as ToolCallId
    const signed = createAssistantMessage({
      content: [{
        type: 'tool-call',
        id: callId,
        name: 'get_weather',
        arguments: '{"city":"Paris"}',
        thoughtSignature: 'sig-abc',
      }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const result = createToolResultMessage({ callId, content: [{ type: 'text', text: '22°C' }], isError: false })
    const followup = createAssistantMessage({
      content: [{ type: 'text', text: 'Paris is 22°C.' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const body = await bodyOf({ messages: [signed, result, followup] })
    expect(body.contents).toEqual([
      {
        role: 'model',
        parts: [{
          functionCall: { id: 'call_sig', name: 'get_weather', args: { city: 'Paris' } },
          thoughtSignature: 'sig-abc',
        }],
      },
      { role: 'user', parts: [{ functionResponse: { id: 'call_sig', name: 'get_weather', response: { output: '22°C' } } }] },
      { role: 'model', parts: [{ text: 'Paris is 22°C.' }] },
    ])
    const unsigned = createAssistantMessage({
      content: [{ type: 'tool-call', id: 'call_abc' as ToolCallId, name: 'ping', arguments: '{}' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const bare = await bodyOf({ messages: [unsigned] })
    expect(bare.contents).toEqual([
      { role: 'model', parts: [{ functionCall: { id: 'call_abc', name: 'ping', args: {} } }] },
    ])
  })

  it('omits the id of a call this adapter synthesized', async () => {
    const synthetic = `${GEMINI_SYNTHETIC_CALL_PREFIX}0`
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: synthetic as ToolCallId, name: 'ping', arguments: '{"a":1}' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const body = await bodyOf({ messages: [assistant] })
    expect(body.contents).toEqual([{
      role: 'model',
      parts: [{ functionCall: { name: 'ping', args: { a: 1 } } }],
    }])
  })

  it('sends a tool result as a functionResponse named after its call', async () => {
    const callId = 'call_abc' as ToolCallId
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: callId, name: 'get_weather', arguments: '{}' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const result = createToolResultMessage({ callId, content: [{ type: 'text', text: '22°C' }], isError: true })
    const body = await bodyOf({ messages: [assistant, result] })
    expect(body.contents).toEqual([
      { role: 'model', parts: [{ functionCall: { id: 'call_abc', name: 'get_weather', args: {} } }] },
      { role: 'user', parts: [{ functionResponse: { id: 'call_abc', name: 'get_weather', response: { output: '22°C' } } }] },
    ])
  })

  it('sends an empty object when a tool result carries no text', async () => {
    const callId = 'call_abc' as ToolCallId
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: callId, name: 'get_weather', arguments: '{}' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const result = createToolResultMessage({ callId, content: [], isError: false })
    const body = await bodyOf({ messages: [assistant, result] })
    const contents = body.contents as { role: string; parts: { functionResponse?: { response: unknown } }[] }[]
    expect(contents[1]?.parts[0]?.functionResponse?.response).toEqual({})
  })

  it('names an image the functionResponse cannot carry instead of dropping it', async () => {
    const callId = 'call_abc' as ToolCallId
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: callId, name: 'read_image', arguments: '{}' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const result = createToolResultMessage({
      callId,
      content: [
        { type: 'text', text: 'here it is' },
        {
          type: 'image',
          attachment: {
            attachmentId: AttachmentId('sha256:0001'),
            mediaType: 'image/png',
            bytes: 3,
            width: 2,
            height: 2,
          },
        },
      ],
      isError: false,
    })
    const body = await bodyOf({ messages: [assistant, result] })
    expect(body.contents).toEqual([
      { role: 'model', parts: [{ functionCall: { id: 'call_abc', name: 'read_image', args: {} } }] },
      {
        role: 'user',
        parts: [{
          functionResponse: {
            id: 'call_abc',
            name: 'read_image',
            response: { output: `here it is${OMITTED_IMAGE_PLACEHOLDER}` },
          },
        }],
      },
    ])
  })

  it('omits the id of a synthesized call on its response too', async () => {
    const callId = `${GEMINI_SYNTHETIC_CALL_PREFIX}0` as ToolCallId
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: callId, name: 'ping', arguments: '{}' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const result = createToolResultMessage({ callId, content: [{ type: 'text', text: 'pong' }], isError: false })
    const body = await bodyOf({ messages: [assistant, result] })
    expect(body.contents).toEqual([
      { role: 'model', parts: [{ functionCall: { name: 'ping', args: {} } }] },
      { role: 'user', parts: [{ functionResponse: { name: 'ping', response: { output: 'pong' } } }] },
    ])
  })

  it('refuses a tool result whose call is not in the request', async () => {
    const result = createToolResultMessage({
      callId: 'call_missing' as ToolCallId,
      content: [{ type: 'text', text: 'late' }],
      isError: false,
    })
    await expect(geminiRequestBody(optionsFor([result]), undefined, noAttachments))
      .rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })

  it('combines adjacent same-role messages into one content', async () => {
    const first = createUserMessage({ content: [{ type: 'text', text: 'one' }], source: { kind: 'user' } })
    const second = createUserMessage({ content: [{ type: 'text', text: 'two' }], source: { kind: 'user' } })
    const body = await bodyOf({ messages: [first, second] })
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'one' }, { text: 'two' }] }])
  })

  it('drops empty text and reasoning blocks and whole empty messages', async () => {
    const empty = createUserMessage({ content: [{ type: 'text', text: '' }], source: { kind: 'user' } })
    const assistant = createAssistantMessage({
      content: [
        { type: 'reasoning', text: 'hidden' },
        { type: 'text', text: '' },
      ],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const body = await bodyOf({ messages: [empty, assistant] })
    expect(body.contents).toEqual([])
  })
})

describe('replayed call arguments', () => {
  it('accepts an empty argument string as the empty object', async () => {
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: 'call_abc' as ToolCallId, name: 'ping', arguments: '  ' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    const body = await bodyOf({ messages: [assistant] })
    expect(body.contents).toEqual([{ role: 'model', parts: [{ functionCall: { id: 'call_abc', name: 'ping', args: {} } }] }])
  })

  it('refuses arguments that do not parse as JSON', async () => {
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: 'call_abc' as ToolCallId, name: 'ping', arguments: '{nope' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    await expect(geminiRequestBody(optionsFor([assistant]), undefined, noAttachments))
      .rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })

  it('refuses arguments that parse to a non-object', async () => {
    const assistant = createAssistantMessage({
      content: [{ type: 'tool-call', id: 'call_abc' as ToolCallId, name: 'ping', arguments: '[1]' }],
      source: { provider: 'gemini-direct', model: 'gemini-2.5-flash' },
    })
    await expect(geminiRequestBody(optionsFor([assistant]), undefined, noAttachments))
      .rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })
})

describe('the generation config', () => {
  it('sends the caller cap over the profile cap over the default', async () => {
    const profile: GeminiModelProfile = { id: 'gemini-2.5-flash', maxTokens: 77 }
    const defaults = await geminiRequestBody(optionsFor([]), undefined, noAttachments)
    const profiled = await geminiRequestBody(optionsFor([]), profile, noAttachments)
    const capped = await geminiRequestBody(optionsFor([], { maxTokens: 9 }), profile, noAttachments)
    const config = (body: Record<string, unknown>): unknown => (body.generationConfig as { maxOutputTokens?: unknown }).maxOutputTokens
    expect(config(defaults)).toBe(GEMINI_DEFAULT_MAX_TOKENS)
    expect(config(profiled)).toBe(77)
    expect(config(capped)).toBe(9)
  })

  it('sends temperature and stop sequences only when given', async () => {
    const bare = await bodyOf({})
    const full = await bodyOf({ temperature: 0.5, stop: ['END'] })
    expect(bare.generationConfig).toEqual({ maxOutputTokens: GEMINI_DEFAULT_MAX_TOKENS })
    expect(full.generationConfig).toEqual({ maxOutputTokens: GEMINI_DEFAULT_MAX_TOKENS, temperature: 0.5, stopSequences: ['END'] })
  })
})

describe('tools and refusals', () => {
  it('declares tools with their JSON Schema whole', async () => {
    const body = await bodyOf({
      tools: [{ name: 'get_weather', description: 'Reads the weather.', parameters: { type: 'object' } }],
    })
    expect(body.tools).toEqual([{
      functionDeclarations: [{
        name: 'get_weather',
        description: 'Reads the weather.',
        parametersJsonSchema: { type: 'object' },
      }],
    }])
  })

  it('omits the tools field when none are declared', async () => {
    const body = await bodyOf({})
    expect(body.tools).toBeUndefined()
  })

  it('refuses a reasoning effort the wire cannot carry', async () => {
    await expect(geminiRequestBody(optionsFor([], { reasoningEffort: 'high' as never }), undefined, noAttachments))
      .rejects.toMatchObject({ failure: { code: 'UNSUPPORTED_OPTION' } })
  })
})

describe('the stream URL', () => {
  it('appends the streaming generateContent resource and asks for server-sent events', () => {
    expect(geminiStreamUrl(endpoint, 'gemini-2.5-flash'))
      .toBe('https://generativelanguage.test/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse')
  })

  it('trims a trailing slash from the base address and encodes the model id', () => {
    expect(geminiStreamUrl({ ...endpoint, baseURL: 'https://relay.test/v1beta/' }, 'gemini 2.5 flash'))
      .toBe('https://relay.test/v1beta/models/gemini%202.5%20flash:streamGenerateContent?alt=sse')
  })
})
