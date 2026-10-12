/**
 * How one assembled harness request projects onto the Messages body: the
 * system slot folds into the top-level `system` field, tool results ride
 * inside user messages as `tool_result` blocks, assistant tool calls replay
 * as `tool_use` blocks with parsed argument objects, and history that cannot
 * be sent is refused or dropped by rule rather than silently rewritten.
 */

import { describe, expect, it } from 'vitest'
import { Context } from '@xlaunch/cordis'
import AttachmentStore from '@xlaunch/attachment'
import type {
  ImageAttachmentRef, ImageRequestPolicy, RequestImageAttachment, SaveImageAttachment,
} from '@xlaunch/attachment'
import { AttachmentId, ImageVariantId } from '@xlaunch/attachment'
import { createAssistantMessage, createMessage, createToolResultMessage, createUserMessage, LlmError } from '@xlaunch/llm'
import type { GenerateOptions, ToolCallId } from '@xlaunch/llm'
import { anthropicRequestBody, anthropicMessagesUrl } from '../src/request.ts'
import { ANTHROPIC_DEFAULT_MAX_TOKENS, ANTHROPIC_IMAGE_REQUEST_POLICY } from '../src/protocol.ts'
import type { AnthropicModelProfile } from '../src/protocol.ts'

const noAttachments = (): undefined => undefined

function optionsFor(messages: GenerateOptions['messages'], overrides: Partial<GenerateOptions> = {}): GenerateOptions {
  return {
    provider: 'claude-direct',
    model: 'claude-sonnet-4-5',
    messages,
    ...overrides,
  }
}

/** Build the body for one user text turn. */
async function bodyOf(overrides: Partial<GenerateOptions>): Promise<Record<string, unknown>> {
  const message = overrides.messages === undefined
    ? [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })]
    : []
  return await anthropicRequestBody(optionsFor(message, overrides), undefined, noAttachments)
}

describe('the system slot', () => {
  it('keeps the request system prompt as the system field', async () => {
    const body = await bodyOf({ system: 'Be brief.' })
    expect(body.system).toBe('Be brief.')
  })

  it('folds system-role history into the system field in order, after the request prompt', async () => {
    const systemMessage = createMessage({
      role: 'system',
      content: [{ type: 'text', text: 'House rules.' }],
      source: { kind: 'plugin', plugin: 'fixture' },
    })
    const body = await bodyOf({
      system: 'Be brief.',
      messages: [systemMessage, createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
    })
    expect(body.system).toBe('Be brief.\n\nHouse rules.')
    expect(body.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'hi' }] }])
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
    expect(body.system).toBe('Be brief.')
  })

  it('omits the system field when nothing contributes one', async () => {
    const body = await bodyOf({})
    expect(body.system).toBeUndefined()
  })
})

describe('message projection', () => {
  it('replays assistant text and tool calls as one assistant turn', async () => {
    const assistant = createAssistantMessage({
      content: [
        { type: 'text', text: 'Calling.' },
        { type: 'tool-call', id: 'toolu_01A' as ToolCallId, name: 'get_weather', arguments: '{"city":"Paris"}' },
      ],
      source: { provider: 'claude-direct', model: 'claude-sonnet-4-5' },
    })
    const body = await bodyOf({ messages: [assistant] })
    expect(body.messages).toEqual([{
      role: 'assistant',
      content: [
        { type: 'text', text: 'Calling.' },
        { type: 'tool_use', id: 'toolu_01A', name: 'get_weather', input: { city: 'Paris' } },
      ],
    }])
  })

  it('sends tool results as tool_result blocks inside the user turn', async () => {
    const callId = 'toolu_01A' as ToolCallId
    const result = createToolResultMessage({ callId, content: [{ type: 'text', text: '22°C' }], isError: true })
    const body = await bodyOf({ messages: [result] })
    expect(body.messages).toEqual([{
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'toolu_01A', content: '22°C', is_error: true }],
    }])
  })

  it('omits empty tool-result content instead of sending an empty string', async () => {
    const result = createToolResultMessage({ callId: 'toolu_01A' as ToolCallId, content: [], isError: false })
    const body = await bodyOf({ messages: [result] })
    expect(body.messages).toEqual([{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_01A' }] }])
  })

  it('flattens nested tool-result content into the tool_result text', async () => {
    const callId = 'toolu_01A' as ToolCallId
    const result = createToolResultMessage({
      callId,
      content: [{
        type: 'tool-result',
        toolCallId: callId,
        content: [
          { type: 'reasoning', text: 'hidden' },
          { type: 'text', text: 'nested' },
        ],
      }],
      isError: false,
    })
    const body = await bodyOf({ messages: [result] })
    expect(body.messages).toEqual([{
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'toolu_01A', content: 'nested' }],
    }])
  })

  it('skips empty text blocks and drops a message they emptied', async () => {
    const body = await bodyOf({
      messages: [
        createUserMessage({ content: [{ type: 'text', text: '' }], source: { kind: 'user' } }),
        createUserMessage({ content: [{ type: 'text', text: 'kept' }], source: { kind: 'user' } }),
      ],
    })
    expect(body.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'kept' }] }])
  })

  it('keeps consecutive same-role turns as separate messages for the endpoint to combine', async () => {
    const body = await bodyOf({
      messages: [
        createUserMessage({ content: [{ type: 'text', text: 'one' }], source: { kind: 'user' } }),
        createUserMessage({ content: [{ type: 'text', text: 'two' }], source: { kind: 'user' } }),
      ],
    })
    expect(body.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'one' }] },
      { role: 'user', content: [{ type: 'text', text: 'two' }] },
    ])
  })

  it('drops messages whose blocks project to nothing', async () => {
    const reasoningOnly = createAssistantMessage({
      content: [{ type: 'reasoning', text: 'hidden' }],
      source: { provider: 'claude-direct', model: 'claude-sonnet-4-5' },
    })
    const body = await bodyOf({ messages: [reasoningOnly] })
    expect(body.messages).toEqual([])
  })

  it('refuses stored tool calls whose arguments do not parse to an object', async () => {
    const broken = createAssistantMessage({
      content: [{ type: 'tool-call', id: 'toolu_01C' as ToolCallId, name: 'ping', arguments: '{oops' }],
      source: { provider: 'claude-direct', model: 'claude-sonnet-4-5' },
    })
    await expect(anthropicRequestBody(optionsFor([broken]), undefined, noAttachments))
      .rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
    const array = createAssistantMessage({
      content: [{ type: 'tool-call', id: 'toolu_01C' as ToolCallId, name: 'ping', arguments: '[1]' }],
      source: { provider: 'claude-direct', model: 'claude-sonnet-4-5' },
    })
    await expect(anthropicRequestBody(optionsFor([array]), undefined, noAttachments))
      .rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })

  it('parses empty arguments as the empty input object', async () => {
    const empty = createAssistantMessage({
      content: [{ type: 'tool-call', id: 'toolu_01D' as ToolCallId, name: 'ping', arguments: '' }],
      source: { provider: 'claude-direct', model: 'claude-sonnet-4-5' },
    })
    const body = await bodyOf({ messages: [empty] })
    expect(body.messages).toEqual([{
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'toolu_01D', name: 'ping', input: {} }],
    }])
  })
})

describe('request controls', () => {
  it('defaults max_tokens for an undeclared model', async () => {
    const body = await bodyOf({})
    expect(body.max_tokens).toBe(ANTHROPIC_DEFAULT_MAX_TOKENS)
  })

  it('applies the profile output cap when the caller names none, and the caller cap over it', async () => {
    const profile: AnthropicModelProfile = { id: 'claude-sonnet-4-5', maxTokens: 77 }
    const defaulted = await anthropicRequestBody(optionsFor([]), profile, noAttachments)
    expect(defaulted.max_tokens).toBe(77)
    const explicit = await anthropicRequestBody(optionsFor([], { maxTokens: 9 }), profile, noAttachments)
    expect(explicit.max_tokens).toBe(9)
  })

  it('omits controls the request does not carry', async () => {
    const body = await bodyOf({})
    expect(body.temperature).toBeUndefined()
    expect(body.stop_sequences).toBeUndefined()
    expect(body.tools).toBeUndefined()
    expect(body.stream).toBe(true)
  })

  it('refuses a reasoning effort instead of silently dropping it', async () => {
    await expect(bodyOf({ reasoningEffort: 'high' as never }))
      .rejects.toMatchObject({ failure: { code: 'UNSUPPORTED_OPTION' } })
  })
})

describe('an image inside a tool result', () => {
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

  it('sends the tool_result content array with the image natively beside its text', async () => {
    const callId = 'toolu_01A' as ToolCallId
    const result = createToolResultMessage({
      callId,
      content: [{
        type: 'tool-result',
        toolCallId: callId,
        content: [
          { type: 'text', text: 'screenshot:' },
          { type: 'image', attachment: ref },
        ],
      }],
      isError: false,
    })
    const store = new StubStore(new Context())
    const body = await anthropicRequestBody(optionsFor([result]), undefined, () => store)
    expect(body.messages).toEqual([{
      role: 'user',
      content: [{
        type: 'tool_result',
        tool_use_id: 'toolu_01A',
        content: [
          { type: 'text', text: 'screenshot:' },
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: Buffer.of(1, 2, 3).toString('base64') } },
        ],
      }],
    }])
    expect(store.seenPolicy).toEqual(ANTHROPIC_IMAGE_REQUEST_POLICY)
  })

  it('refuses a nested image when no attachment store is mounted', async () => {
    const callId = 'toolu_01A' as ToolCallId
    const result = createToolResultMessage({
      callId,
      content: [{ type: 'image', attachment: ref }],
      isError: false,
    })
    await expect(anthropicRequestBody(optionsFor([result]), undefined, noAttachments))
      .rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })
  })
})

describe('the endpoint URL', () => {
  it('appends /messages once to a base ending at the version segment', () => {
    expect(anthropicMessagesUrl({ baseURL: 'https://api.anthropic.com/v1', timeoutMs: 1_000 }))
      .toBe('https://api.anthropic.com/v1/messages')
    expect(anthropicMessagesUrl({ baseURL: 'https://proxy.test/v1/', timeoutMs: 1_000 }))
      .toBe('https://proxy.test/v1/messages')
  })
})

describe('an unusable request', () => {
  it('reports a refusal through LlmError so the failure vocabulary holds', async () => {
    await expect(bodyOf({ reasoningEffort: 'high' as never })).rejects.toBeInstanceOf(LlmError)
  })
})
