/**
 * The native Gemini adapter: one wire protocol ({@link GEMINI_PROTOCOL}) to
 * as many routes as its owner registers. The adapter owns only its protocol
 * identity — defaults, retry-policy path, and the stream translation; the
 * registry contract lives on the shared {@link RoutedWireAdapter}, which the
 * gateway adapter serves `gemini` routes through.
 *
 * @module @xlaunch/llm-gemini/adapter
 */

import type {
  LlmResolvedModelInfo,
  RoutedWireDefaults,
  RoutedWireDeps,
} from '@xlaunch/llm'
import { resolveRoutedModel, RoutedWireAdapter } from '@xlaunch/llm'
import { streamGeminiCall } from './stream.ts'
import {
  GEMINI_DEFAULT_CONTEXT_WINDOW,
  GEMINI_DEFAULT_INPUT,
  GEMINI_DEFAULT_MAX_TOKENS,
} from './protocol.ts'
import type { GeminiModelProfile, GeminiRoute } from './protocol.ts'

/** Everything the adapter reads at dispatch time, never captured at construction. */
export type GeminiAdapterDeps = RoutedWireDeps<GeminiRoute>

/** The capacities the generateContent wire applies when a model profile declares none. */
const GEMINI_DEFAULTS: RoutedWireDefaults = {
  input: GEMINI_DEFAULT_INPUT,
  contextWindow: GEMINI_DEFAULT_CONTEXT_WINDOW,
  maxTokens: GEMINI_DEFAULT_MAX_TOKENS,
}

/**
 * Resolve metadata for one exact model of a Gemini route. See
 * {@link resolveRoutedModel} for the metadata rules: an undeclared id
 * resolves by identity, and reasoning-effort metadata is never produced
 * because the generateContent wire takes no reasoning-effort field — an
 * effort-bearing request to one of these routes is refused before dispatch.
 * @param provider - the registered route.
 * @param model - the exact model id.
 * @param profile - the declared model profile, when the model is a declared one.
 * @returns resolved model metadata.
 */
export function resolveGeminiModel(
  provider: string,
  model: string,
  profile: GeminiModelProfile | undefined,
): LlmResolvedModelInfo {
  return resolveRoutedModel(provider, model, profile, GEMINI_DEFAULTS)
}

/** The adapter behind the Gemini wire, serving every registered route. */
export class GeminiAdapter extends RoutedWireAdapter<GeminiRoute> {
  /**
   * @param deps - dispatch-time dependencies, re-read per operation.
   */
  constructor(deps: GeminiAdapterDeps) {
    super(deps, {
      policyPath: 'llm-gemini',
      defaults: GEMINI_DEFAULTS,
      streamCall: streamGeminiCall,
    })
  }
}
