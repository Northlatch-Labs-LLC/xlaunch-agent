/**
 * The native Anthropic Messages adapter: one wire protocol
 * ({@link ANTHROPIC_PROTOCOL}) to as many routes as its owner registers. The
 * adapter owns only its protocol identity — defaults, retry-policy path, and
 * the stream translation; the registry contract lives on the shared
 * {@link RoutedWireAdapter}, which the gateway adapter serves
 * `anthropic-messages` routes through.
 *
 * @module @xlaunch/llm-anthropic/adapter
 */

import type {
  LlmResolvedModelInfo,
  RoutedWireDefaults,
  RoutedWireDeps,
} from '@xlaunch/llm'
import { resolveRoutedModel, RoutedWireAdapter } from '@xlaunch/llm'
import { streamAnthropicCall } from './stream.ts'
import {
  ANTHROPIC_DEFAULT_CONTEXT_WINDOW,
  ANTHROPIC_DEFAULT_INPUT,
  ANTHROPIC_DEFAULT_MAX_TOKENS,
} from './protocol.ts'
import type { AnthropicModelProfile, AnthropicRoute } from './protocol.ts'

/** Everything the adapter reads at dispatch time, never captured at construction. */
export type AnthropicAdapterDeps = RoutedWireDeps<AnthropicRoute>

/** The capacities the Messages wire applies when a model profile declares none. */
const ANTHROPIC_DEFAULTS: RoutedWireDefaults = {
  input: ANTHROPIC_DEFAULT_INPUT,
  contextWindow: ANTHROPIC_DEFAULT_CONTEXT_WINDOW,
  maxTokens: ANTHROPIC_DEFAULT_MAX_TOKENS,
}

/**
 * Resolve metadata for one exact model of an Anthropic Messages route. See
 * {@link resolveRoutedModel} for the metadata rules: an undeclared id
 * resolves by identity, and reasoning-effort metadata is never produced
 * because the Messages API takes no reasoning-effort field — an
 * effort-bearing request to one of these routes is refused before dispatch.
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
  return resolveRoutedModel(provider, model, profile, ANTHROPIC_DEFAULTS)
}

/** The adapter behind the Anthropic Messages wire, serving every registered route. */
export class AnthropicAdapter extends RoutedWireAdapter<AnthropicRoute> {
  /**
   * @param deps - dispatch-time dependencies, re-read per operation.
   */
  constructor(deps: AnthropicAdapterDeps) {
    super(deps, {
      policyPath: 'llm-anthropic',
      defaults: ANTHROPIC_DEFAULTS,
      streamCall: streamAnthropicCall,
    })
  }
}
