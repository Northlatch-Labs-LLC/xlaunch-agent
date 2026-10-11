/**
 * Transport and refusal helpers shared by every wire adapter: server-sent-event
 * decoding, transport-fault classification, refusal construction, and the
 * route-table metadata methods every route-owning adapter re-derives. Keeping
 * one copy here is the same move as the shared credential check: two adapters
 * translating the same HTTP facts must not drift.
 *
 * @module @xlaunch/llm/adapter-transport
 */

import { errorChain } from './error.ts'
import { LlmError } from './llm-error.ts'
import type { LlmProviderInfo } from './types.ts'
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
