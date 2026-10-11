/**
 * Transport and stream translation: one POST to the Messages endpoint, its
 * refusal statuses mapped into the harness failure vocabulary, and the
 * server-sent event sequence decoded into harness stream chunks. Blocks are
 * announced by the provider before their first delta, so tool calls open at
 * their `content_block_start`; text and reasoning blocks open lazily so the
 * stream never yields an empty block. Usage, assembled blocks, and the
 * terminal finish are flushed at the end in the order the chunk protocol
 * requires.
 *
 * @module @xlaunch/llm-anthropic/stream
 */

import type { AttachmentStore } from '@xlaunch/attachment'
import {
  attributionHeaders,
  EMPTY_RESPONSE_CODE,
  failTransport,
  guardedSseEvents,
  LlmError,
  readRefusalDetail,
  refusalLlmError,
  retryAfterHeaderMs,
} from '@xlaunch/llm'
import type { FinishReason, GenerateOptions, StreamChunk, TokenUsage, ToolCallId } from '@xlaunch/llm'
import { anthropicRequestBody, anthropicMessagesUrl } from './request.ts'
import { ANTHROPIC_API_VERSION } from './protocol.ts'
import type { AnthropicEndpoint, AnthropicModelProfile } from './protocol.ts'
import type { WireEvent } from './wire-types.ts'

/** The usage fields accumulated across one stream, with every part resolved. */
type AccumulatedUsage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

/** Mutable state for one open streamed block. */
interface OpenBlock {
  /** The provider block index this state accumulates. */
  wireIndex: number
  /** The harness block index handed out at open time. */
  index: number
  kind: 'text' | 'reasoning' | 'tool-call'
  /** Tool call identity, captured at `content_block_start`. */
  id?: ToolCallId
  /** Tool name; empty for every non-tool block. */
  name: string
  text: string
}

/**
 * Map an in-band error event onto the stable failure code. A streamed refusal
 * carries no status, so the provider's own error type decides; the overloaded
 * type is the streaming form of the 529 answer.
 * @param type - the provider error type, when the event named one.
 * @returns the stable failure code.
 */
function codeForErrorType(type: string | undefined): string {
  if (type === 'rate_limit_error') return 'RATE_LIMIT'
  if (type === 'authentication_error' || type === 'permission_error' || type === 'billing_error') {
    return 'AUTHENTICATION'
  }
  if (type === 'overloaded_error' || type === 'api_error') return 'SERVER'
  return 'PROVIDER'
}

/**
 * Say what a refused request means in the words a person acts on, then the
 * provider's own text whole.
 * @param provider - the route that refused.
 * @param status - the HTTP status it answered with.
 * @param detail - its body text.
 * @param retryAfterMs - the delay it asked for, if any.
 * @returns the failure message.
 */
function describeRefusal(
  provider: string,
  status: number,
  detail: string,
  retryAfterMs: number | undefined,
): string {
  const refusal = `${provider} returned ${String(status)}: ${detail}`
  return retryAfterMs === undefined
    ? refusal
    : `${refusal} (the provider asked to be retried after about ${String(Math.max(1, Math.round(retryAfterMs / 1000)))} s)`
}

/**
 * Translate provider token accounting into the harness vocabulary. Anthropic
 * already reports disjoint counts — `input_tokens` excludes cached tokens —
 * so the cache fields map directly, and the total is derived from the
 * authoritative parts.
 * @param usage - the provider usage fields seen on the stream.
 * @returns harness token usage.
 */
function projectUsage(usage: AccumulatedUsage): TokenUsage {
  const input = Math.max(0, usage.input_tokens)
  const output = Math.max(0, usage.output_tokens)
  const cacheRead = Math.max(0, usage.cache_read_input_tokens)
  const cacheWrite = Math.max(0, usage.cache_creation_input_tokens)
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: input + output + cacheRead + cacheWrite,
    ...cacheRead === 0 ? {} : { cacheReadTokens: cacheRead },
    ...cacheWrite === 0 ? {} : { cacheWriteTokens: cacheWrite },
  }
}

/**
 * Map the provider stop reason onto the harness vocabulary. Unknown reasons
 * fall through to a clean stop: the provider said why it ended in its own
 * vocabulary, and a stop is the neutral word for an answer it chose to end.
 * @param reason - the provider stop reason.
 * @param sawToolCall - whether any tool call block was emitted.
 * @returns the harness finish reason.
 */
function projectFinish(reason: string | undefined, sawToolCall: boolean): FinishReason {
  if (reason === 'tool_use' || sawToolCall) return { kind: 'tool-calls' }
  if (reason === 'max_tokens') return { kind: 'max-tokens' }
  return { kind: 'stop' }
}

/** Narrow one announced response block to its type tag, or undefined when unknown. */
function blockType(contentBlock: unknown): string | undefined {
  if (typeof contentBlock !== 'object' || contentBlock === null) return undefined
  const type = (contentBlock as { type?: unknown }).type
  return typeof type === 'string' ? type : undefined
}

/** Read a string field a payload may or may not carry. */
function stringField(container: unknown, key: string): string | undefined {
  if (typeof container !== 'object' || container === null) return undefined
  const value = (container as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : undefined
}

/**
 * Dispatch one call to the endpoint and translate its stream.
 * @param options - the assembled request.
 * @param endpoint - the endpoint facts of the route.
 * @param apiKey - the resolved credential; absent sends no key header.
 * @param attachments - the mounted attachment store, when one is mounted.
 * @param profile - the configured model profile, when the model is a declared one.
 * @returns the harness chunk stream.
 */
export async function* streamAnthropicCall(
  options: GenerateOptions,
  endpoint: AnthropicEndpoint,
  apiKey: string | undefined,
  attachments: () => AttachmentStore | undefined,
  profile: AnthropicModelProfile | undefined,
): AsyncGenerator<StreamChunk> {
  const body = await anthropicRequestBody(options, profile, attachments)
  const timeout = AbortSignal.timeout(endpoint.timeoutMs)
  const signal = options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout])
  let response: Response
  try {
    response = await fetch(anthropicMessagesUrl(endpoint), {
      method: 'POST',
      headers: {
        ...attributionHeaders(),
        ...endpoint.headers,
        'content-type': 'application/json',
        'anthropic-version': ANTHROPIC_API_VERSION,
        ...apiKey === undefined || apiKey.length === 0 ? {} : { 'x-api-key': apiKey },
      },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    // A refused connection, a reset, or the route's own deadline: none of
    // these reach the provider, so none carries provider facts to report.
    failTransport(error, timeout, options.signal)
  }
  if (!response.ok || response.body === null) {
    const detail = await readRefusalDetail(response)
    const retryAfterMs = retryAfterHeaderMs(response)
    throw refusalLlmError(options.provider, response.status, detail, retryAfterMs, describeRefusal)
  }

  const open = new Map<number, OpenBlock>()
  const opened: OpenBlock[] = []
  let next = 0
  let usage: AccumulatedUsage | undefined
  let stopReason: string | undefined
  let closed = false
  let sawToolCall = false

  /**
   * Open one harness block for a provider block index, or return the state
   * already accumulating for it.
   * @param wireIndex - the provider block index.
   * @param kind - the block kind announced by the provider.
   * @param id - the tool call id, for tool-call blocks.
   * @param name - the tool name, for tool-call blocks.
   * @returns the open state, appended to the opened order.
   */
  const openBlock = (wireIndex: number, kind: OpenBlock['kind'], id?: ToolCallId, name?: string): OpenBlock => {
    const existing = open.get(wireIndex)
    if (existing !== undefined) return existing
    const state: OpenBlock = {
      wireIndex,
      index: next++,
      kind,
      ...id === undefined ? {} : { id },
      name: name ?? '',
      text: '',
    }
    if (kind === 'tool-call') sawToolCall = true
    open.set(wireIndex, state)
    opened.push(state)
    return state
  }

  // A transport fault mid-answer is delivered in band, after the blocks and
  // the accounting already read are closed: those chunks were really
  // received, and dropping them would lose the attempt's own record of how
  // far the answer got. Anything that is not a classified failure is this
  // adapter's own defect and propagates.
  let broken: LlmError | undefined
  try {
    for await (const event of guardedSseEvents<WireEvent>(response.body, timeout, options.signal)) {
      switch (event.type) {
        case 'message_start': {
          const usageFields = event.message?.usage
          if (usageFields !== undefined) {
            usage = {
              input_tokens: usageFields.input_tokens ?? 0,
              output_tokens: usageFields.output_tokens ?? 0,
              cache_read_input_tokens: usageFields.cache_read_input_tokens ?? 0,
              cache_creation_input_tokens: usageFields.cache_creation_input_tokens ?? 0,
            }
          }
          break
        }
        case 'content_block_start': {
          const kind = blockType(event.content_block)
          const wireIndex = typeof event.index === 'number' ? event.index : -1
          if (kind === 'tool_use') {
            const id = stringField(event.content_block, 'id')
            const name = stringField(event.content_block, 'name')
            const state = openBlock(wireIndex, 'tool-call', (id ?? `toolu_${String(wireIndex)}`) as ToolCallId, name)
            yield { type: 'block-start', index: state.index, blockType: 'tool-call' }
            // A tool_use block can arrive with its whole input when the
            // endpoint does not stream it; replay it as one delta so the
            // assembled arguments stay the raw JSON string end to end.
            const input = (event.content_block as { input?: unknown }).input
            if (input !== null && typeof input === 'object' && Object.keys(input).length > 0) {
              const args = JSON.stringify(input)
              state.text += args
              yield {
                type: 'tool-call-delta',
                index: state.index,
                id: state.id as ToolCallId,
                ...state.name ? { name: state.name } : {},
                argumentsDelta: args,
              }
            }
          }
          // Text and reasoning blocks open lazily on their first non-empty
          // delta; redacted and unknown block kinds carry nothing to stream.
          break
        }
        case 'content_block_delta': {
          const wireIndex = typeof event.index === 'number' ? event.index : -1
          const delta = event.delta
          const text = typeof delta?.text === 'string' ? delta.text : undefined
          const thought = typeof delta?.thinking === 'string' ? delta.thinking : undefined
          const args = typeof delta?.partial_json === 'string' ? delta.partial_json : undefined
          if (text !== undefined && text.length > 0) {
            const state = openBlock(wireIndex, 'text')
            if (state.text.length === 0) yield { type: 'block-start', index: state.index, blockType: 'text' }
            state.text += text
            yield { type: 'text-delta', index: state.index, text }
          } else if (thought !== undefined && thought.length > 0) {
            const state = openBlock(wireIndex, 'reasoning')
            if (state.text.length === 0) yield { type: 'block-start', index: state.index, blockType: 'reasoning' }
            state.text += thought
            yield { type: 'reasoning-delta', index: state.index, text: thought }
          } else if (args !== undefined && args.length > 0) {
            const state = open.get(wireIndex)
            if (state !== undefined && state.kind === 'tool-call') {
              state.text += args
              yield {
                type: 'tool-call-delta',
                index: state.index,
                id: state.id as ToolCallId,
                ...state.name ? { name: state.name } : {},
                argumentsDelta: args,
              }
            }
          }
          // Signature deltas attest thinking content the harness never
          // replays; citation deltas ride on text the harness already has.
          break
        }
        case 'message_delta': {
          const reason = event.delta?.stop_reason
          if (typeof reason === 'string') stopReason = reason
          const usageFields = event.usage
          if (usageFields !== undefined) {
            usage = {
              input_tokens: usageFields.input_tokens ?? usage?.input_tokens ?? 0,
              output_tokens: usageFields.output_tokens ?? usage?.output_tokens ?? 0,
              cache_read_input_tokens: usageFields.cache_read_input_tokens ?? usage?.cache_read_input_tokens ?? 0,
              cache_creation_input_tokens: usageFields.cache_creation_input_tokens ?? usage?.cache_creation_input_tokens ?? 0,
            }
          }
          break
        }
        case 'message_stop':
          closed = true
          break
        case 'error':
          throw new LlmError(
            `${options.provider} streamed an error: ${stringField(event.error, 'message')
              ?? 'the provider reported a failure without a message'}`,
            codeForErrorType(stringField(event.error, 'type')),
          )
        default:
          // Ping events carry no payload, and unknown event types are skipped
          // so an endpoint extending the protocol stays readable.
          break
      }
    }
  } catch (error) {
    if (!(error instanceof LlmError)) throw error
    broken = error
  }

  for (const state of opened) {
    if (state.kind === 'tool-call') {
      yield {
        type: 'block-end',
        index: state.index,
        block: { type: 'tool-call', id: state.id as ToolCallId, name: state.name, arguments: state.text },
      }
    } else if (state.kind === 'text') {
      yield { type: 'block-end', index: state.index, block: { type: 'text', text: state.text } }
    } else {
      yield { type: 'block-end', index: state.index, block: { type: 'reasoning', text: state.text } }
    }
  }
  if (usage !== undefined) yield { type: 'usage', usage: projectUsage(usage) }
  // A completion that finished cleanly and carried nothing is not an answer.
  // Committing it would end the turn with an empty assistant message, so it
  // is reported as the code the retry policy already lists for it.
  if (broken === undefined && stopReason !== undefined && opened.length === 0) {
    yield {
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: 'model returned a completed response with no content', code: EMPTY_RESPONSE_CODE },
      },
    }
    return
  }
  if (broken !== undefined) {
    yield { type: 'finish', reason: { kind: 'error', failure: broken.failure } }
    return
  }
  // A body that simply stops, with no stop reason and no message_stop, is a
  // truncated answer. Reporting it as a clean stop would commit a half
  // message as if the model had chosen to end there, so it is delivered as a
  // transport failure the policy can retry — in band, because the blocks
  // already read stay on the attempt.
  if (stopReason === undefined && !closed) {
    yield {
      type: 'finish',
      reason: { kind: 'error', failure: { message: 'Stream ended without a stop reason', code: 'TRANSPORT' } },
    }
    return
  }
  yield { type: 'finish', reason: projectFinish(stopReason, sawToolCall) }
}
