/**
 * Transport and stream translation: one POST to the streaming generateContent
 * endpoint, its refusal statuses mapped into the harness failure vocabulary,
 * and the server-sent event sequence decoded into harness stream chunks.
 * Every event is one whole `GenerateContentResponse`: text and thought parts
 * arrive incrementally, `functionCall` parts arrive complete, and the stream
 * closes after the chunk whose candidate carries a `finishReason` — the close
 * marker this wire has instead of a terminal sentinel event. Blocks are
 * opened lazily so the stream never yields an empty block, and usage,
 * assembled blocks, and the terminal finish are flushed at the end in the
 * order the chunk protocol requires.
 *
 * @module @xlaunch/llm-gemini/stream
 */

import type { AttachmentStore } from '@xlaunch/attachment'
import {
  attributionHeaders,
  flushStreamResult,
  guardedSseEvents,
  LlmError,
  postWireRequest,
  refusalMessage,
} from '@xlaunch/llm'
import type { FinishReason, GenerateOptions, StreamChunk, TokenUsage, ToolCallId } from '@xlaunch/llm'
import { geminiRequestBody, geminiStreamUrl } from './request.ts'
import type { GeminiEndpoint, GeminiModelProfile } from './protocol.ts'
import type { WireChunk, WirePart, WireUsageMetadata } from './wire-types.ts'

/**
 * The usage fields accumulated across one stream, with every part resolved.
 * Chunks report cumulative counts, so the last chunk read wins.
 */
interface AccumulatedUsage {
  /** Effective prompt size, cache reads included. */
  promptTokenCount: number
  /** Tokens the response candidates produced. */
  candidatesTokenCount: number
  /** Tokens of thought content. */
  thoughtsTokenCount: number
  /** Prompt tokens served from cache; part of the prompt count. */
  cachedContentTokenCount: number
  /** The provider's own total, when it reported one. */
  totalTokenCount?: number
}

/** Mutable state for one open streamed block. */
interface OpenBlock {
  /** The harness block index handed out at open time. */
  index: number
  kind: 'text' | 'reasoning' | 'tool-call'
  /** Tool call identity; a call the model sent without one gets a stand-in. */
  id?: ToolCallId
  /** Tool name; empty for every non-tool block. */
  name: string
  text: string
  /** The call part's reasoning-state signature, when the provider bound one. */
  thoughtSignature?: string
}

/**
 * Map an in-band error's Google RPC status onto the stable failure code.
 * @param status - the error's status string, when the chunk named one.
 * @returns the stable failure code.
 */
function codeForErrorStatus(status: string | undefined): string {
  if (status === 'RESOURCE_EXHAUSTED') return 'RATE_LIMIT'
  if (status === 'UNAUTHENTICATED' || status === 'PERMISSION_DENIED') return 'AUTHENTICATION'
  if (status === 'INTERNAL' || status === 'UNAVAILABLE' || status === 'DEADLINE_EXCEEDED') return 'SERVER'
  return 'PROVIDER'
}

/**
 * Translate provider token accounting into the harness vocabulary. Gemini
 * reports `promptTokenCount` *including* cached tokens — the opposite of the
 * harness convention, where input excludes cache reads — so the cached count
 * is subtracted before mapping, the cache read maps on its own, and the
 * provider's total is preserved when the endpoint reported one.
 * @param usage - the provider usage fields seen on the stream.
 * @returns harness token usage.
 */
function projectUsage(usage: AccumulatedUsage): TokenUsage {
  const prompt = Math.max(0, usage.promptTokenCount)
  const cached = Math.min(prompt, Math.max(0, usage.cachedContentTokenCount))
  const output = Math.max(0, usage.candidatesTokenCount)
  const thoughts = Math.max(0, usage.thoughtsTokenCount)
  const input = prompt - cached
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: usage.totalTokenCount ?? input + output + cached + thoughts,
    ...cached === 0 ? {} : { cacheReadTokens: cached },
    ...thoughts === 0 ? {} : { reasoningTokens: thoughts },
  }
}

/**
 * Map the provider finish reason onto the harness vocabulary. The enum is a
 * merge-extensible union — new reasons appear without notice — so unknown
 * reasons fall through to a clean stop: the provider said why it ended in
 * its own vocabulary, and a stop is the neutral word for an answer it chose
 * to end.
 * @param reason - the provider finish reason.
 * @param sawToolCall - whether any tool call block was emitted.
 * @returns the harness finish reason.
 */
function projectFinish(reason: string | undefined, sawToolCall: boolean): FinishReason {
  if (sawToolCall) return { kind: 'tool-calls' }
  if (reason === 'MAX_TOKENS') return { kind: 'max-tokens' }
  return { kind: 'stop' }
}

/** Narrow one payload to an object, or undefined when it is not one. */
function asObject(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

/** Read a string field a payload may or may not carry. */
function stringField(container: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = container?.[key]
  return typeof value === 'string' ? value : undefined
}

/**
 * Narrow one streamed part to its function invocation, or undefined when the
 * part is not a well-formed call: a call without a name cannot be correlated
 * with a harness tool, so it is skipped.
 * @param part - the streamed part.
 * @returns the call's name, id, argument object, and reasoning-state signature.
 */
function functionCallOf(part: WirePart): {
  id: string | undefined
  name: string
  args: Record<string, unknown>
  thoughtSignature: string | undefined
} | undefined {
  const call = asObject(part.functionCall)
  const name = stringField(call, 'name')
  if (call === undefined || name === undefined) return undefined
  const args = asObject(call.args)
  return {
    id: stringField(call, 'id'),
    name,
    args: args ?? {},
    thoughtSignature: typeof part.thoughtSignature === 'string' ? part.thoughtSignature : undefined,
  }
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
export async function* streamGeminiCall(
  options: GenerateOptions,
  endpoint: GeminiEndpoint,
  apiKey: string | undefined,
  attachments: () => AttachmentStore | undefined,
  profile: GeminiModelProfile | undefined,
): AsyncGenerator<StreamChunk> {
  const body = await geminiRequestBody(options, profile, attachments)
  const timeout = AbortSignal.timeout(endpoint.timeoutMs)
  const response = await postWireRequest(geminiStreamUrl(endpoint, options.model), {
    ...attributionHeaders(),
    ...endpoint.headers,
    ...apiKey === undefined || apiKey.length === 0 ? {} : { 'x-goog-api-key': apiKey },
  }, JSON.stringify(body), timeout, options.signal, options.provider, refusalMessage)

  // One open text and one open reasoning block: parts stream in order and
  // carry no indexes, so each kind accumulates into a single block.
  let text: OpenBlock | undefined
  let reasoning: OpenBlock | undefined
  const toolCalls: OpenBlock[] = []
  const opened: OpenBlock[] = []
  let next = 0
  let syntheticCalls = 0
  let usage: AccumulatedUsage | undefined
  let stopReason: string | undefined
  let blocked: string | undefined
  let sawToolCall = false

  /**
   * Open one harness block of a kind, or return the state already
   * accumulating for it.
   * @param kind - the streamed block kind the part carries.
   * @returns the open state, appended to the opened order.
   */
  const openBlock = (kind: 'text' | 'reasoning'): OpenBlock => {
    const existing = kind === 'text' ? text : reasoning
    if (existing !== undefined) return existing
    const state: OpenBlock = { index: next++, kind, name: '', text: '' }
    if (kind === 'text') text = state
    else reasoning = state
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
    for await (const event of guardedSseEvents<WireChunk>(response.body, timeout, options.signal)) {
      if (event.error !== undefined && event.error !== null) {
        const error = asObject(event.error)
        throw new LlmError(
          `${options.provider} streamed an error: ${stringField(error, 'message')
            ?? 'the provider reported a failure without a message'}`,
          codeForErrorStatus(stringField(error, 'status')),
        )
      }
      const fields = event.usageMetadata
      if (fields !== undefined) {
        const count = (key: keyof WireUsageMetadata): number => {
          const value = fields[key]
          return typeof value === 'number' && Number.isFinite(value) ? value : 0
        }
        usage = {
          promptTokenCount: count('promptTokenCount'),
          candidatesTokenCount: count('candidatesTokenCount'),
          thoughtsTokenCount: count('thoughtsTokenCount'),
          cachedContentTokenCount: count('cachedContentTokenCount'),
          ...typeof fields.totalTokenCount === 'number' && Number.isFinite(fields.totalTokenCount)
            ? { totalTokenCount: fields.totalTokenCount }
            : {},
        }
      }
      const block = stringField(asObject(event.promptFeedback), 'blockReason')
      if (block !== undefined) blocked = block
      const candidate = event.candidates?.[0]
      if (candidate === undefined) continue
      const reason = stringField(asObject(candidate), 'finishReason')
      if (reason !== undefined) stopReason = reason
      for (const part of candidate.content?.parts ?? []) {
        const call = functionCallOf(part)
        if (call !== undefined) {
          sawToolCall = true
          const id = (call.id ?? `gemini-fc-${String(syntheticCalls++)}`) as ToolCallId
          // The signature rides the delta and the assembled block: Gemini
          // refuses a later request that replays a signed call without it.
          const state: OpenBlock = {
            index: next++,
            kind: 'tool-call',
            id,
            name: call.name,
            text: '',
            ...call.thoughtSignature === undefined ? {} : { thoughtSignature: call.thoughtSignature },
          }
          toolCalls.push(state)
          opened.push(state)
          const args = JSON.stringify(call.args)
          state.text = args
          yield { type: 'block-start', index: state.index, blockType: 'tool-call' }
          yield {
            type: 'tool-call-delta',
            index: state.index,
            id,
            name: call.name,
            argumentsDelta: args,
            ...call.thoughtSignature === undefined ? {} : { thoughtSignature: call.thoughtSignature },
          }
          continue
        }
        const value = typeof part.text === 'string' ? part.text : undefined
        if (value === undefined || value.length === 0) continue
        // A thought part is thinking content; any other text part is answer.
        if (part.thought === true) {
          const state = openBlock('reasoning')
          if (state.text.length === 0) yield { type: 'block-start', index: state.index, blockType: 'reasoning' }
          state.text += value
          yield { type: 'reasoning-delta', index: state.index, text: value }
        } else {
          const state = openBlock('text')
          if (state.text.length === 0) yield { type: 'block-start', index: state.index, blockType: 'text' }
          state.text += value
          yield { type: 'text-delta', index: state.index, text: value }
        }
      }
    }
  } catch (error) {
    if (!(error instanceof LlmError)) throw error
    broken = error
  }

  // This wire has no end-of-stream marker event: the close marker is the
  // finish reason itself, so a stream is closed exactly when it named one.
  yield* flushStreamResult(opened, usage === undefined ? undefined : projectUsage(usage), {
    provider: options.provider,
    closed: stopReason !== undefined,
    broken,
    blocked,
    stopReason,
    sawToolCall,
  }, projectFinish)
}
