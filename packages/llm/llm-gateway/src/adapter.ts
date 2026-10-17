/**
 * The Xlaunch Gateway adapter: one wire protocol (OpenAI chat completions) to
 * as many addresses as configuration declares. The shipped route points at an
 * Xlaunch Gateway, which owns vendor selection, key rotation, quota accounting
 * and failover; a declared route points wherever its profile says, and the
 * caller owns those concerns instead.
 *
 * Every route is resolved per operation from the route id the request names, so
 * a settings edit — including adding or removing a route — lands without a
 * restart and without a request observing a half-applied change.
 *
 * @module @xlaunch/llm-gateway/adapter
 */

import type { AttachmentStore, ImageAttachmentRef } from '@xlaunch/attachment'
import type {
  ResolvedRetryPolicy,
  FinishReason,
  GenerateOptions,
  LlmFailure,
  LlmModelInfo,
  LlmResolvedModelInfo,
  Message,
  StreamChunk,
  TokenUsage,
  ToolCallId,
  ToolSchema,
} from '@xlaunch/llm'
import {
  attributionHeaders,
  blocksToText,
  EMPTY_RESPONSE_CODE,
  failTransport,
  guardedSseEvents,
  LlmAdapter,
  LlmError,
  providerInfoFor,
  readRefusalDetail,
  refusalLlmError,
  retryAfterHeaderMs,
  routeRetryPolicy,
} from '@xlaunch/llm'
import { DEFAULT_CONTEXT_WINDOW, DEFAULT_INPUT, DEFAULT_MAX_TOKENS } from './config.ts'
import { ANTHROPIC_PROTOCOL, resolveAnthropicModel, streamAnthropicCall } from '@xlaunch/llm-anthropic'
import { GEMINI_PROTOCOL, resolveGeminiModel, streamGeminiCall } from '@xlaunch/llm-gemini'
import type { GatewayModelProfile, ResolvedGatewayRoute } from './config.ts'

/** Request version bounds for an image sent inline as base64. */
const IMAGE_REQUEST_POLICY = { maxPixels: 1_150_000, maxBytes: 3_500_000 } as const

/** Everything the adapter reads at dispatch time, never captured at construction. */
export interface GatewayAdapterDeps {
  /**
   * The route this id currently resolves to, or undefined when configuration
   * no longer declares it. Re-read per operation so settings edits land without
   * a restart.
   */
  route: (provider: string) => ResolvedGatewayRoute | undefined
  /**
   * Resolve the credential this route's profile references. A route that
   * references none resolves to undefined, and the request carries no
   * Authorization header.
   */
  resolveApiKey: (provider: string) => Promise<string | undefined>
  /** The attachment store, when one is mounted; absent means images cannot be sent. */
  attachments: () => AttachmentStore | undefined
}

/** One OpenAI-shaped wire message. */
interface WireMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content?: string | WireContentPart[] | null
  tool_calls?: WireToolCall[]
  tool_call_id?: string
}

/** One multimodal content part. */
type WireContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

/** One assistant tool invocation on the wire. */
interface WireToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

/** A streamed choice delta. */
interface WireDelta {
  content?: string | null
  reasoning_content?: string | null
  reasoning?: string | null
  tool_calls?: {
    index?: number
    id?: string
    function?: { name?: string; arguments?: string }
  }[]
}

/** One decoded server-sent event payload. */
interface WireChunk {
  choices?: { delta?: WireDelta; finish_reason?: string | null }[]
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
    prompt_tokens_details?: { cached_tokens?: number }
    completion_tokens_details?: { reasoning_tokens?: number }
  } | null
}

/** Mutable state for one open content block. */
interface OpenBlock {
  index: number
  text: string
}

/** Mutable state for one accumulating tool call. */
interface OpenToolCall {
  index: number
  id: ToolCallId
  name: string
  args: string
}

/**
 * Encode one request image as an inline data URL.
 * @param store - the mounted attachment store.
 * @param ref - durable normalized image reference.
 * @param signal - cancellation for the read.
 * @returns a base64 data URL carrying the request version of the image.
 */
async function imageDataUrl(
  store: AttachmentStore,
  ref: ImageAttachmentRef,
  signal?: AbortSignal,
): Promise<string> {
  const version = await store.readImageRequest(ref, IMAGE_REQUEST_POLICY, signal)
  return `data:${version.mediaType};base64,${Buffer.from(version.data).toString('base64')}`
}

/**
 * Project one harness message onto the wire. A message carrying a tool result
 * becomes a `tool` message; an assistant message carrying tool calls keeps them
 * beside its text; everything else becomes an ordinary content message.
 * @param message - the harness message.
 * @param deps - adapter dependencies, for image reads.
 * @param signal - cancellation for image reads.
 * @returns the wire messages this one message produces, in order.
 */
async function projectMessage(
  message: Message,
  deps: GatewayAdapterDeps,
  signal?: AbortSignal,
): Promise<WireMessage[]> {
  const results: WireMessage[] = []
  const toolResults = message.content.filter(block => block.type === 'tool-result')
  for (const block of toolResults) {
    results.push({
      role: 'tool',
      tool_call_id: String(block.toolCallId),
      content: blocksToText(block.content),
    })
  }
  const toolCalls: WireToolCall[] = []
  const parts: WireContentPart[] = []
  for (const block of message.content) {
    switch (block.type) {
      case 'text':
        if (block.text.length > 0) parts.push({ type: 'text', text: block.text })
        break
      case 'image': {
        const store = deps.attachments()
        if (store === undefined) {
          throw new LlmError('no attachment store is mounted, so an image cannot be sent', 'INVALID_REQUEST')
        }
        parts.push({ type: 'image_url', image_url: { url: await imageDataUrl(store, block.attachment, signal) } })
        break
      }
      case 'tool-call':
        toolCalls.push({
          id: String(block.id),
          type: 'function',
          function: { name: block.name, arguments: block.arguments },
        })
        break
      default:
        // Reasoning is not replayed to the provider, tool results were taken
        // above, and files are projected to text before an adapter sees them.
        break
    }
  }
  if (parts.length === 0 && toolCalls.length === 0) return results
  const role = message.role === 'system' ? 'system' : message.role
  const onlyText = parts.every(part => part.type === 'text')
  const content = onlyText ? parts.map(part => part.text).join('') : parts
  if (role === 'assistant' && toolCalls.length > 0) {
    results.push({ role, content: parts.length === 0 ? null : content, tool_calls: toolCalls })
    return results
  }
  results.push({ role, content })
  return results
}

/**
 * Build the complete request body for one call.
 * @param options - the assembled request.
 * @param profile - the configured model entry, when the model is a declared one.
 * @param deps - adapter dependencies, for image reads.
 * @returns the JSON body to POST.
 */
async function buildBody(
  options: GenerateOptions,
  profile: GatewayModelProfile | undefined,
  deps: GatewayAdapterDeps,
): Promise<Record<string, unknown>> {
  const messages: WireMessage[] = []
  if (options.system !== undefined && options.system.length > 0) {
    messages.push({ role: 'system', content: options.system })
  }
  for (const message of options.messages) {
    messages.push(...await projectMessage(message, deps, options.signal))
  }
  const body: Record<string, unknown> = {
    model: options.model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    // Stable per-session cache routing key (OpenAI prompt_cache_key): the
    // same session's requests hash to the same cache shard, so the reusable
    // prefix is actually found. Ordinary sessions and aux purposes key
    // separately so a title/summary call never evicts conversation cache.
    ...options.sessionId === undefined ? {} : {
      prompt_cache_key: `session:${options.sessionId}${options.purpose === undefined ? '' : `:${options.purpose}`}`,
    },
  }
  const maxTokens = options.maxTokens ?? profile?.maxTokens
  if (maxTokens !== undefined) body.max_tokens = maxTokens
  if (options.temperature !== undefined) body.temperature = options.temperature
  if (options.stop !== undefined && options.stop.length > 0) body.stop = options.stop
  if (options.tools !== undefined && options.tools.length > 0) body.tools = wireTools(options.tools)
  const effort = options.reasoningEffort === undefined
    ? undefined
    : profile?.reasoningEfforts?.[String(options.reasoningEffort)]
  if (effort !== undefined && effort.length > 0) body.reasoning_effort = effort
  return body
}

/**
 * Project tool schemas onto the wire shape.
 * @param tools - harness tool schemas.
 * @returns the provider `tools` array.
 */
function wireTools(tools: readonly ToolSchema[]): unknown[] {
  return tools.map(tool => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }))
}

/**
 * Translate provider token accounting into the harness vocabulary, whose
 * counts are disjoint: cached input is reported separately and subtracted out
 * of the uncached input count.
 * @param usage - the provider usage object.
 * @returns harness token usage.
 */
function projectUsage(usage: NonNullable<WireChunk['usage']>): TokenUsage {
  const prompt = usage.prompt_tokens ?? 0
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0
  const reasoning = usage.completion_tokens_details?.reasoning_tokens
  return {
    inputTokens: Math.max(0, prompt - cached),
    outputTokens: usage.completion_tokens ?? 0,
    ...usage.total_tokens === undefined ? {} : { totalTokens: usage.total_tokens },
    ...cached === 0 ? {} : { cacheReadTokens: cached },
    ...reasoning === undefined ? {} : { reasoningTokens: reasoning },
  }
}

/**
 * Map the provider stop reason onto the harness vocabulary.
 * @param reason - the provider `finish_reason`.
 * @param sawToolCall - whether any tool call block was emitted.
 * @returns the harness finish reason.
 */
function projectFinish(reason: string | undefined, sawToolCall: boolean): FinishReason {
  if (reason === 'tool_calls' || sawToolCall) return { kind: 'tool-calls' }
  if (reason === 'length') return { kind: 'max-tokens' }
  return { kind: 'stop' }
}

/**
 * How long the provider asked to be left alone, in milliseconds from now.
 *
 * The Xlaunch Gateway puts an absolute `retryAtMs` in its error body — the
 * soonest its benched keys come back — and stamps the matching `Retry-After`;
 * other OpenAI-compatible providers send the header alone. The body is read
 * first because it is exact to the millisecond where the header is rounded to
 * the second. A time already passed is no request at all, and the policy's own
 * backoff applies.
 * @param response - the refused response.
 * @param detail - its body text, already read.
 * @returns a positive delay, or undefined when the provider named none.
 */
function retryAfterOf(response: Response, detail: string): number | undefined {
  try {
    const now = Date.now()
    const parsed: unknown = JSON.parse(detail)
    const at = typeof parsed === 'object' && parsed !== null && 'error' in parsed
      && typeof parsed.error === 'object' && parsed.error !== null && 'retryAtMs' in parsed.error
      ? parsed.error.retryAtMs
      : undefined
    if (typeof at === 'number' && Number.isFinite(at) && at > now) return Math.ceil(at - now)
  } catch {
    // Not JSON, or not the gateway's shape: the header is the only word left.
  }
  return retryAfterHeaderMs(response)
}

/**
 * Say when the provider will take the request again, in the words a person
 * acts on, then the provider's own text whole.
 * @param provider - the route that refused.
 * @param status - the HTTP status it answered with.
 * @param detail - its body text.
 * @param retryAfterMs - the delay it asked for, if any.
 * @returns the failure message.
 */
function describeRefusal(provider: string, status: number, detail: string, retryAfterMs: number | undefined): string {
  const refusal = `${provider} returned ${String(status)}: ${detail}`
  if (retryAfterMs === undefined) return refusal
  const at = new Date(Date.now() + retryAfterMs).toISOString().replace(/\.\d{3}Z$/u, 'Z')
  const minutes = Math.round(retryAfterMs / 60_000)
  const wait = retryAfterMs < 90_000
    ? `${String(Math.max(1, Math.round(retryAfterMs / 1000)))} s`
    : minutes < 120
      ? `${String(minutes)} min`
      : `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`
  return `${provider} has no capacity until ${at} (about ${wait}); ${refusal}`
}

/** The adapter behind the Xlaunch LLM seam, serving every configured route. */
export class GatewayAdapter extends LlmAdapter {
  /**
   * @param deps - dispatch-time dependencies, re-read per operation.
   */
  constructor(private readonly deps: GatewayAdapterDeps) {
    super()
  }

  /**
   * The route this id resolves to, refusing when configuration no longer
   * declares it. The registry releases a withdrawn route before a new request
   * can name it, so reaching this refusal means a request already in flight
   * outlived its profile; failing it by name beats dispatching it at whatever
   * address happens to be left.
   * @param provider - the registered route.
   * @returns the resolved route.
   */
  private routeOf(provider: string): ResolvedGatewayRoute {
    const route = this.deps.route(provider)
    if (route === undefined) {
      throw new LlmError(`no route named "${provider}" is configured`, 'INVALID_REQUEST')
    }
    return route
  }

  /**
   * Describe one route this adapter owns.
   * @param provider - the registered route.
   * @returns display metadata carrying the configured name.
   */
  override providerInfo(provider: string): { id: string; name: string } {
    return providerInfoFor(this.deps.route(provider), provider)
  }

  /**
   * Return the retry policy this route declares.
   * @param provider - the registered route.
   * @returns the resolved policy, or undefined to use the registry defaults.
   */
  override providerRetryPolicy(provider: string): ResolvedRetryPolicy | undefined {
    return routeRetryPolicy(this.deps.route(provider), `llm-gateway.${provider}.retryPolicy`)
  }

  /**
   * List the models the configuration declares.
   * @param provider - the registered route.
   * @returns the declared models in configured order.
   */
  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.routeOf(provider).models.map(model => ({
      provider,
      id: model.id,
      name: model.name ?? model.id,
      inputModalities: model.input ?? DEFAULT_INPUT,
    })))
  }

  /**
   * Resolve metadata for one exact model. An id the configuration does not
   * declare still resolves, because the Gateway may serve models this Bench
   * was never told about. An `anthropic-messages` route resolves through the
   * Anthropic metadata rules, and a `gemini` route through the Gemini rules;
   * neither protocol declares reasoning efforts.
   * @param provider - the registered route.
   * @param model - the exact model id.
   * @returns resolved model metadata.
   */
  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const route = this.routeOf(provider)
    const profile = route.models.find(entry => entry.id === model)
    if (route.api === ANTHROPIC_PROTOCOL) {
      return Promise.resolve(resolveAnthropicModel(provider, model, profile))
    }
    if (route.api === GEMINI_PROTOCOL) {
      return Promise.resolve(resolveGeminiModel(provider, model, profile))
    }
    if (profile === undefined) {
      return Promise.resolve({ provider, id: model, name: model })
    }
    const efforts = Object.keys(profile.reasoningEfforts ?? {})
    return Promise.resolve({
      provider,
      id: profile.id,
      name: profile.name ?? profile.id,
      inputModalities: profile.input ?? DEFAULT_INPUT,
      context: { contextWindow: profile.contextWindow ?? DEFAULT_CONTEXT_WINDOW },
      defaultMaxTokens: profile.maxTokens ?? DEFAULT_MAX_TOKENS,
      ...efforts.length === 0 ? {} : {
        reasoning: { efforts: efforts.map(id => ({ id: id as never, name: id })) },
      },
    })
  }

  /**
   * Dispatch one call to the route the request names and translate its stream.
   * The route's protocol selects the wire: `anthropic-messages` and `gemini`
   * routes are translated by their own packages, everything else speaks the
   * OpenAI chat completions protocol.
   * @param options - the assembled request.
   * @returns the harness chunk stream.
   */
  async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const route = this.routeOf(options.provider)
    const profile = route.models.find(entry => entry.id === options.model)
    const apiKey = await this.deps.resolveApiKey(options.provider)
    if (route.api === ANTHROPIC_PROTOCOL) {
      yield* streamAnthropicCall(options, route, apiKey, this.deps.attachments, profile)
      return
    }
    if (route.api === GEMINI_PROTOCOL) {
      yield* streamGeminiCall(options, route, apiKey, this.deps.attachments, profile)
      return
    }
    const body = await buildBody(options, profile, this.deps)
    const timeout = AbortSignal.timeout(route.timeoutMs)
    const signal = options.signal === undefined
      ? timeout
      : AbortSignal.any([options.signal, timeout])
    let response: Response
    try {
      response = await fetch(`${route.baseURL.replace(/\/+$/u, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          ...attributionHeaders(),
          ...route.headers,
          'content-type': 'application/json',
          ...apiKey === undefined ? {} : { authorization: `Bearer ${apiKey}` },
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
      const retryAfterMs = retryAfterOf(response, detail)
      throw refusalLlmError(options.provider, response.status, detail, retryAfterMs, describeRefusal)
    }

    let next = 0
    let text: OpenBlock | undefined
    let reasoning: OpenBlock | undefined
    const toolCalls = new Map<number, OpenToolCall>()
    let usage: TokenUsage | undefined
    let finish: string | undefined

    const closed = { properly: false }
    // A transport fault mid-answer is delivered in band, after the blocks and
    // the accounting already read are closed: those chunks were really
    // received, and dropping them would lose the attempt's own record of how
    // far the answer got. Anything that is not a classified transport failure
    // is this adapter's own defect and propagates.
    let broken: LlmFailure | undefined
    try {
      for await (const chunk of guardedSseEvents<WireChunk>(response.body, timeout, options.signal, { sentinel: '[DONE]', closed })) {
        if (chunk.usage !== undefined && chunk.usage !== null) usage = projectUsage(chunk.usage)
        const choice = chunk.choices?.[0]
        if (choice === undefined) continue
        if (choice.finish_reason !== undefined && choice.finish_reason !== null) finish = choice.finish_reason
        const delta = choice.delta
        if (delta === undefined) continue

        const thought = delta.reasoning_content ?? delta.reasoning
        if (thought !== undefined && thought !== null && thought.length > 0) {
          if (reasoning === undefined) {
            reasoning = { index: next++, text: '' }
            yield { type: 'block-start', index: reasoning.index, blockType: 'reasoning' }
          }
          reasoning.text += thought
          yield { type: 'reasoning-delta', index: reasoning.index, text: thought }
        }

        if (delta.content !== undefined && delta.content !== null && delta.content.length > 0) {
          if (text === undefined) {
            text = { index: next++, text: '' }
            yield { type: 'block-start', index: text.index, blockType: 'text' }
          }
          text.text += delta.content
          yield { type: 'text-delta', index: text.index, text: delta.content }
        }

        for (const entry of delta.tool_calls ?? []) {
          const key = entry.index ?? 0
          let open = toolCalls.get(key)
          if (open === undefined) {
            open = {
              index: next++,
              id: (entry.id ?? `call_${String(key)}_${String(Date.now())}`) as ToolCallId,
              name: '',
              args: '',
            }
            toolCalls.set(key, open)
            yield { type: 'block-start', index: open.index, blockType: 'tool-call' }
          }
          if (entry.id !== undefined && entry.id.length > 0) open.id = entry.id as ToolCallId
          const name = entry.function?.name
          if (name !== undefined && name.length > 0) open.name = name
          const args = entry.function?.arguments ?? ''
          open.args += args
          yield {
            type: 'tool-call-delta',
            index: open.index,
            id: open.id,
            ...name === undefined ? {} : { name },
            argumentsDelta: args,
          }
        }
      }
    } catch (error) {
      if (!(error instanceof LlmError)) throw error
      broken = error.failure
    }

    if (reasoning !== undefined) {
      yield { type: 'block-end', index: reasoning.index, block: { type: 'reasoning', text: reasoning.text } }
    }
    if (text !== undefined) {
      yield { type: 'block-end', index: text.index, block: { type: 'text', text: text.text } }
    }
    for (const open of toolCalls.values()) {
      yield {
        type: 'block-end',
        index: open.index,
        block: { type: 'tool-call', id: open.id, name: open.name, arguments: open.args },
      }
    }
    if (usage !== undefined) yield { type: 'usage', usage }
    // A body that simply stops, with no finish_reason and no [DONE], is a
    // truncated answer. Reporting it as a clean stop would commit a half
    // message as if the model had chosen to end there, so it is delivered as
    // a transport failure the policy can retry — in band, because the blocks
    // already read stay on the attempt.
    // A completion that finished cleanly and carried nothing is not an answer.
    // Committing it would end the turn with an empty assistant message, so it
    // is reported as the code the retry policy already lists for it.
    if (broken === undefined && finish !== undefined && next === 0) {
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
      yield { type: 'finish', reason: { kind: 'error', failure: broken } }
      return
    }
    if (finish === undefined && !closed.properly) {
      yield {
        type: 'finish',
        reason: { kind: 'error', failure: { message: 'Stream ended without finish_reason', code: 'TRANSPORT' } },
      }
      return
    }
    yield { type: 'finish', reason: projectFinish(finish, toolCalls.size > 0) }
  }
}
