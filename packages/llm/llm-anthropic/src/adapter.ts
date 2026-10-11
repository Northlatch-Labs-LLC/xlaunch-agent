/**
 * The native Anthropic Messages adapter: one wire protocol
 * ({@link ANTHROPIC_PROTOCOL}) to as many routes as its owner registers. The
 * adapter owns only route resolution and metadata; the request and stream
 * translation live beside it so the gateway adapter can serve
 * `anthropic-messages` routes through the same code.
 *
 * @module @xlaunch/llm-anthropic/adapter
 */

import type { AttachmentStore } from '@xlaunch/attachment'
import type {
  GenerateOptions,
  LlmModelInfo,
  LlmProviderInfo,
  LlmResolvedModelInfo,
  StreamChunk,
} from '@xlaunch/llm'
import { LlmAdapter, LlmError, providerInfoFor, routeRetryPolicy } from '@xlaunch/llm'
import type { ResolvedRetryPolicy } from '@xlaunch/llm'
import { streamAnthropicCall } from './stream.ts'
import {
  ANTHROPIC_DEFAULT_CONTEXT_WINDOW,
  ANTHROPIC_DEFAULT_INPUT,
  ANTHROPIC_DEFAULT_MAX_TOKENS,
} from './protocol.ts'
import type { AnthropicEndpoint, AnthropicModelProfile, AnthropicRoute } from './protocol.ts'

/** Everything the adapter reads at dispatch time, never captured at construction. */
export interface AnthropicAdapterDeps {
  /**
   * The route this id currently resolves to, or undefined when the owner no
   * longer declares it. Re-read per operation so configuration edits land
   * without a restart.
   */
  route: (provider: string) => AnthropicRoute | undefined
  /**
   * Resolve the credential this route references. A route that references
   * none resolves to undefined, and the request carries no key header.
   */
  resolveApiKey: (provider: string) => Promise<string | undefined>
  /** The attachment store, when one is mounted; absent means images cannot be sent. */
  attachments: () => AttachmentStore | undefined
}

/**
 * Resolve metadata for one exact model of an Anthropic Messages route. An id
 * the route does not declare still resolves, because the endpoint may serve
 * models the route was never told about. Reasoning-effort metadata is never
 * produced: the Messages API takes no reasoning-effort field, so an
 * effort-bearing request to one of these routes is refused before dispatch.
 * A declared modality list that is empty resolves to the defaults too,
 * because the gateway's settings schema materializes an absent `input` array
 * as empty rather than absent.
 * @param provider - the registered route.
 * @param model - the exact model id.
 * @param profile - the declared model profile, when the model is a declared one.
 * @returns resolved model metadata.
 */
export function resolveAnthropicModel(
  provider: string,
  model: string,
  profile: AnthropicModelProfile | undefined,
): LlmResolvedModelInfo {
  if (profile === undefined) return { provider, id: model, name: model }
  return {
    provider,
    id: profile.id,
    name: profile.name ?? profile.id,
    inputModalities: profile.input === undefined || profile.input.length === 0
      ? ANTHROPIC_DEFAULT_INPUT
      : profile.input,
    context: { contextWindow: profile.contextWindow ?? ANTHROPIC_DEFAULT_CONTEXT_WINDOW },
    defaultMaxTokens: profile.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS,
  }
}

/** The adapter behind the Anthropic Messages wire, serving every registered route. */
export class AnthropicAdapter extends LlmAdapter {
  /**
   * @param deps - dispatch-time dependencies, re-read per operation.
   */
  constructor(private readonly deps: AnthropicAdapterDeps) {
    super()
  }

  /**
   * The route this id resolves to, refusing when the owner no longer declares
   * it. The registry releases a withdrawn route before a new request can name
   * it, so reaching this refusal means a request already in flight outlived
   * its profile; failing it by name beats dispatching it at whatever address
   * happens to be left.
   * @param provider - the registered route.
   * @returns the resolved route.
   */
  private routeOf(provider: string): AnthropicRoute {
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
  override providerInfo(provider: string): LlmProviderInfo {
    return providerInfoFor(this.deps.route(provider), provider)
  }

  /**
   * Return the retry policy this route declares.
   * @param provider - the registered route.
   * @returns the resolved policy, or undefined to use the registry defaults.
   */
  override providerRetryPolicy(provider: string): ResolvedRetryPolicy | undefined {
    return routeRetryPolicy(this.deps.route(provider), `llm-anthropic.${provider}.retryPolicy`)
  }

  /**
   * List the models the configuration declares.
   * @param provider - the registered route.
   * @returns the declared models in configured order.
   */
  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.routeOf(provider).models?.map(model => ({
      provider,
      id: model.id,
      name: model.name ?? model.id,
      inputModalities: model.input === undefined || model.input.length === 0
        ? ANTHROPIC_DEFAULT_INPUT
        : model.input,
    })) ?? [])
  }

  /**
   * Resolve metadata for one exact model. See {@link resolveAnthropicModel}
   * for the metadata rules.
   * @param provider - the registered route.
   * @param model - the exact model id.
   * @returns resolved model metadata.
   */
  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const profile = this.routeOf(provider).models?.find(entry => entry.id === model)
    return Promise.resolve(resolveAnthropicModel(provider, model, profile))
  }

  /**
   * Dispatch one call to the route the request names and translate its stream.
   * @param options - the assembled request.
   * @returns the harness chunk stream.
   */
  async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const route = this.routeOf(options.provider)
    const profile = route.models?.find(entry => entry.id === options.model)
    const apiKey = await this.deps.resolveApiKey(options.provider)
    const endpoint: AnthropicEndpoint = {
      baseURL: route.baseURL,
      ...route.headers === undefined ? {} : { headers: route.headers },
      timeoutMs: route.timeoutMs,
    }
    yield* streamAnthropicCall(options, endpoint, apiKey, this.deps.attachments, profile)
  }
}
