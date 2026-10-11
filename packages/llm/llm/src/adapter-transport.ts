/**
 * Transport and refusal helpers shared by every wire adapter: server-sent-event
 * decoding, transport-fault classification, refusal construction, and the
 * route-table metadata methods every route-owning adapter re-derives. Keeping
 * one copy here is the same move as the shared credential check: two adapters
 * translating the same HTTP facts must not drift.
 *
 * @module @xlaunch/llm/adapter-transport
 */

import { errorChain, EMPTY_RESPONSE_CODE } from './error.ts'
import { LlmError } from './llm-error.ts'
import type { ToolCallId } from './brand.ts'
import type {
  FinishReason, LlmProviderInfo, StreamChunk, TokenUsage,
} from './types.ts'
import { resolveRetryPolicy } from './retry-policy.ts'
import type { ResolvedRetryPolicy, RetryPolicyConfig } from './retry-policy.ts'

/**
 * The retry code a refused request carries, so the route's policy can act on
 * it. A 429 is `RATE_LIMIT`, which the policy retries after the provider's own
 * delay; a 5xx — Anthropic's overload answer included — is `SERVER`; a 401 or
 * 403 is the caller's credential; anything else is the provider's word and is
 * not retried.
 * @param status - the HTTP status the provider answered with.
 * @returns the stable failure code.
 */
export function codeForStatus(status: number): string {
  if (status === 401 || status === 403) return 'AUTHENTICATION'
  if (status === 429) return 'RATE_LIMIT'
  if (status >= 500) return 'SERVER'
  return 'PROVIDER'
}

/**
 * How long the provider asked to be left alone, in milliseconds from now,
 * from a `Retry-After` header spelled as seconds or as an HTTP date. A time
 * already passed is no request at all, and the policy's own backoff applies.
 * @param response - the refused response.
 * @returns a positive delay, or undefined when the provider named none.
 */
export function retryAfterHeaderMs(response: Response): number | undefined {
  const header = response.headers.get('retry-after')?.trim()
  if (header === undefined || header.length === 0) return undefined
  const now = Date.now()
  if (/^\d+$/u.test(header)) {
    const seconds = Number(header)
    return seconds > 0 ? seconds * 1000 : undefined
  }
  const date = Date.parse(header)
  return Number.isFinite(date) && date > now ? Math.ceil(date - now) : undefined
}

/**
 * Classify a failure of the transport itself, so the route's retry policy can
 * act on it. Without this the raw error reaches the agent loop, which flattens
 * anything that is not an {@link LlmError} to `UNKNOWN` — a code no retry
 * policy lists. A caller who cancelled is not a failure to classify: their
 * error passes through untouched.
 * @param error - the caught value.
 * @param timeout - the route's own deadline signal.
 * @param caller - the caller's cancellation signal, when one was supplied.
 * @returns never: the function only throws.
 * @throws the classified {@link LlmError}, or the original on cancellation.
 */
export function failTransport(error: unknown, timeout: AbortSignal, caller: AbortSignal | undefined): never {
  if (caller?.aborted === true) throw error
  if (timeout.aborted) throw new LlmError(`Request timed out: ${errorChain(error)}`, 'TIMEOUT')
  // The raw chain is kept whole after a phrase that says what happened: an
  // operator reading "fetch failed: other side closed" alone cannot tell it
  // from a fault of ours.
  throw new LlmError(`Connection error: ${errorChain(error)}`, 'TRANSPORT')
}

/** Options of {@link readSseEvents}: the end-of-stream sentinel an endpoint uses, if any. */
export interface SseEventsOptions {
  /**
   * The payload that ends the stream cleanly. When given, seeing it marks
   * `closed` and ends the iteration; when absent, the body ending is the only
   * end, and the caller learns proper closure from its own protocol events.
   */
  sentinel?: string
  /** Set when the provider closed the stream properly through the sentinel. */
  closed?: { properly: boolean }
}

/**
 * Decode a server-sent event stream into parsed JSON payloads. Each event
 * carries one `data:` line; a payload that does not parse is skipped rather
 * than failing the whole response, because a proxy may inject keep-alive
 * comments.
 * @param body - the response body stream.
 * @param options - the endpoint's sentinel, when it ends with one.
 * @returns each decoded payload in arrival order.
 */
export async function* readSseEvents<Payload = unknown>(
  body: ReadableStream<Uint8Array>,
  options: SseEventsOptions = {},
): AsyncGenerator<Payload> {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(bytes, { stream: true })
    let cut = buffer.indexOf('\n')
    while (cut !== -1) {
      const line = buffer.slice(0, cut).trim()
      buffer = buffer.slice(cut + 1)
      cut = buffer.indexOf('\n')
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (options.sentinel !== undefined && payload === options.sentinel) {
        if (options.closed !== undefined) options.closed.properly = true
        return
      }
      try {
        yield JSON.parse(payload) as Payload
      } catch {
        continue
      }
    }
  }
}

/**
 * Re-yield decoded server-sent events, classifying a failure of the body
 * itself. Only the read is guarded: an error raised while translating a chunk
 * is the adapter's own defect and must not be reported as a transport fault
 * the harness will retry.
 * @param body - the response body.
 * @param timeout - the route's own deadline signal.
 * @param caller - the caller's cancellation signal, when one was supplied.
 * @param options - the endpoint's sentinel, when it ends with one.
 * @returns the decoded payloads.
 */
export async function* guardedSseEvents<Payload = unknown>(
  body: ReadableStream<Uint8Array>,
  timeout: AbortSignal,
  caller: AbortSignal | undefined,
  options: SseEventsOptions = {},
): AsyncGenerator<Payload> {
  const events = readSseEvents<Payload>(body, options)[Symbol.asyncIterator]()
  for (;;) {
    let step: IteratorResult<Payload>
    try {
      step = await events.next()
    } catch (error) {
      failTransport(error, timeout, caller)
    }
    if (step.done === true) return
    yield step.value
  }
}

/**
 * Read the body text a refusal reports to a person, bounded to what a failure
 * message may carry.
 * @param response - the refused response.
 * @returns `no response body` when none exists, else the bounded body text.
 */
export async function readRefusalDetail(response: Response): Promise<string> {
  return response.body === null ? 'no response body' : (await response.text()).slice(0, 2000)
}

/**
 * POST one wire request and return its response, refusing anything that does
 * not reach a streamed answer. A connection the provider never saw, the
 * route's own deadline, a refusal status, and a missing body stream each land
 * in their harness vocabulary here, so every wire adapter's dispatch reads
 * the same.
 * @param url - the endpoint URL to post to.
 * @param headers - the request headers, content type and credential included.
 * @param body - the serialized JSON request body.
 * @param timeout - the route deadline signal.
 * @param callerSignal - the caller's cancellation, when one was passed.
 * @param provider - the route whose request this is, for the refusal words.
 * @param describe - the adapter's refusal phrasing.
 * @returns the streaming response, whose body is always present.
 */
export async function postWireRequest(
  url: string,
  headers: Record<string, string>,
  body: string,
  timeout: AbortSignal,
  callerSignal: AbortSignal | undefined,
  provider: string,
  describe: (provider: string, status: number, detail: string, retryAfterMs: number | undefined) => string,
): Promise<Response & { body: ReadableStream<Uint8Array> }> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body,
      signal: callerSignal === undefined ? timeout : AbortSignal.any([callerSignal, timeout]),
    })
  } catch (error) {
    // A refused connection, a reset, or the route's own deadline: none of
    // these reach the provider, so none carries provider facts to report.
    failTransport(error, timeout, callerSignal)
  }
  if (!response.ok || response.body === null) {
    const detail = await readRefusalDetail(response)
    const retryAfterMs = retryAfterHeaderMs(response)
    throw refusalLlmError(provider, response.status, detail, retryAfterMs, describe)
  }
  return response as Response & { body: ReadableStream<Uint8Array> }
}

/**
 * Build the error a refused request raises: the provider's own words, a
 * person-facing phrase from the adapter that owns the route, and the facts the
 * retry policy acts on.
 * @param provider - the route that refused.
 * @param status - the HTTP status it answered with.
 * @param detail - its bounded body text from {@link readRefusalDetail}.
 * @param retryAfterMs - the delay it asked for, if any.
 * @param describe - the owning adapter's refusal phrasing.
 * @returns the classified refusal error.
 */
export function refusalLlmError(
  provider: string,
  status: number,
  detail: string,
  retryAfterMs: number | undefined,
  describe: (provider: string, status: number, detail: string, retryAfterMs: number | undefined) => string,
): LlmError {
  return new LlmError(describe(provider, status, detail, retryAfterMs), codeForStatus(status), {
    status,
    ...retryAfterMs === undefined ? {} : { providerRetryAfterMs: retryAfterMs },
  })
}

/**
 * Describe one route this adapter owns. The registry refuses a route whose
 * metadata carries an empty name, and a profile may spell its display name as
 * the empty string, so the route id stands in for an absent name and a blank
 * one alike.
 * @param route - the resolved route, or undefined when configuration no longer declares it.
 * @param provider - the registered route.
 * @returns display metadata carrying the configured name.
 */
export function providerInfoFor(route: { displayName?: string } | undefined, provider: string): LlmProviderInfo {
  const name = route?.displayName
  return { id: provider, name: name === undefined || name.length === 0 ? provider : name }
}

/**
 * The retry policy a route declares, resolved against its owner's diagnostic
 * path. An undefined route yields no policy rather than a refusal: the
 * registry may ask about a route while releasing it, and the defaults are the
 * right answer.
 * @param route - the resolved route, or undefined when configuration no longer declares it.
 * @param path - diagnostic path naming the route config that owns the policy.
 * @returns the resolved policy, or undefined to use the registry defaults.
 */
export function routeRetryPolicy(
  route: { retryPolicy?: RetryPolicyConfig } | undefined,
  path: string,
): ResolvedRetryPolicy | undefined {
  if (route === undefined) return undefined
  return resolveRetryPolicy(route.retryPolicy, path)
}

/**
 * Say what a refused request means in the words a person acts on, then the
 * provider's own text whole. Every native wire adapter phrases its refusals
 * with this one message; a route-owning adapter with more context of its own
 * (the gateway, which knows when its route has no capacity at all) passes its
 * own phrasing to {@link refusalLlmError} instead.
 * @param provider - the route that refused.
 * @param status - the HTTP status it answered with.
 * @param detail - its body text.
 * @param retryAfterMs - the delay it asked for, if any.
 * @returns the failure message.
 */
export function refusalMessage(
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

/** Mutable state for one block a translated stream opened. */
export interface OpenStreamBlock {
  /** The harness block index handed out at open time. */
  index: number
  kind: 'text' | 'reasoning' | 'tool-call'
  /** Tool call identity, for tool-call blocks. */
  id?: ToolCallId
  /** Tool name; empty for every non-tool block. */
  name: string
  /** Accumulated text: answer, reasoning, or raw JSON arguments. */
  text: string
  /** The call's provider reasoning-state signature, when the wire bound one; replayed as `ToolCallBlock.thoughtSignature`. */
  thoughtSignature?: string
}

/** How one translated stream ended, decided by the adapter that read it. */
export interface StreamTail {
  /** The route whose stream this was, for the failure messages. */
  provider: string
  /** Whether the provider sent its own end-of-stream marker. */
  closed: boolean
  /** The in-band failure, when the provider streamed one. */
  broken: LlmError | undefined
  /** The reason a blocked prompt was refused, when it was refused. */
  blocked: string | undefined
  /** The provider's stop reason, when it named one. */
  stopReason: string | undefined
  /** Whether any tool call block was emitted. */
  sawToolCall: boolean
}

/**
 * Close one translated stream: assembled blocks end whole in their open
 * order, usage arrives before the terminal finish, and the finish itself
 * follows the adapters' shared precedence — a refusal reason the provider
 * named beats a silent stop, a completed but empty answer is the retryable
 * `EMPTY_RESPONSE`, an in-band failure carries its own classification, a body
 * that stops without a stop reason is a retriable transport fault, and only
 * then does the provider's own stop reason map onto the harness vocabulary.
 * @param opened - the blocks the translation opened, in open order.
 * @param usage - the translated usage, when the provider reported any.
 * @param tail - how the stream ended.
 * @param projectFinish - the protocol's stop-reason mapping.
 * @returns the closing chunks of the stream, delegable into an async stream.
 */
export function* flushStreamResult(
  opened: readonly OpenStreamBlock[],
  usage: TokenUsage | undefined,
  tail: StreamTail,
  projectFinish: (reason: string | undefined, sawToolCall: boolean) => FinishReason,
): Generator<StreamChunk> {
  for (const state of opened) {
    if (state.kind === 'tool-call') {
      yield {
        type: 'block-end',
        index: state.index,
        block: {
          type: 'tool-call',
          id: state.id as ToolCallId,
          name: state.name,
          arguments: state.text,
          ...state.thoughtSignature === undefined ? {} : { thoughtSignature: state.thoughtSignature },
        },
      }
    } else if (state.kind === 'text') {
      yield { type: 'block-end', index: state.index, block: { type: 'text', text: state.text } }
    } else {
      yield { type: 'block-end', index: state.index, block: { type: 'reasoning', text: state.text } }
    }
  }
  if (usage !== undefined) yield { type: 'usage', usage }
  // A prompt the provider refused before generating carries no candidates
  // and no stop reason, so it would otherwise read as a truncated stream. It
  // is neither: the provider named a reason for not generating, and that
  // reason is the failure to report.
  if (tail.broken === undefined && tail.blocked !== undefined) {
    yield {
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: `${tail.provider} blocked the prompt: ${tail.blocked}`, code: 'PROVIDER' },
      },
    }
    return
  }
  // A completion that finished cleanly and carried nothing is not an answer.
  // Committing it would end the turn with an empty assistant message, so it
  // is reported as the code the retry policy already lists for it.
  if (tail.broken === undefined && tail.stopReason !== undefined && opened.length === 0) {
    yield {
      type: 'finish',
      reason: {
        kind: 'error',
        failure: { message: 'model returned a completed response with no content', code: EMPTY_RESPONSE_CODE },
      },
    }
    return
  }
  if (tail.broken !== undefined) {
    yield { type: 'finish', reason: { kind: 'error', failure: tail.broken.failure } }
    return
  }
  // A body that simply stops, with no stop reason and no end-of-stream
  // marker, is a truncated answer. Reporting it as a clean stop would commit
  // a half message as if the model had chosen to end there, so it is
  // delivered as a transport failure the policy can retry — in band, because
  // the blocks already read stay on the attempt.
  if (tail.stopReason === undefined && !tail.closed) {
    yield {
      type: 'finish',
      reason: { kind: 'error', failure: { message: 'Stream ended without a stop reason', code: 'TRANSPORT' } },
    }
    return
  }
  yield { type: 'finish', reason: projectFinish(tail.stopReason, tail.sawToolCall) }
}
