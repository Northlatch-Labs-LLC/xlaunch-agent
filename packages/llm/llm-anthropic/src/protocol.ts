/**
 * The protocol identity and connection facts of the Anthropic Messages wire:
 * the id routes are declared under, the headers and endpoint shape every
 * request carries, and the capacities applied when a model profile declares
 * none. Facts verified against the Messages API reference
 * (docs.anthropic.com/en/api/messages, streaming and vision guides).
 *
 * @module @xlaunch/llm-anthropic/protocol
 */

import type { RetryPolicyConfig } from '@xlaunch/llm'

/** The protocol id a route declares to be served through this wire. */
export const ANTHROPIC_PROTOCOL = 'anthropic-messages'

/** The API version header every Messages request sends; the published GA version. */
export const ANTHROPIC_API_VERSION = '2023-06-01'

/**
 * Combined request and response capacity applied to a model that declares
 * none: the standard 200K-token context window of the Claude model family.
 */
export const ANTHROPIC_DEFAULT_CONTEXT_WINDOW = 200_000

/**
 * Per-request output cap applied when neither the caller nor the model
 * profile names one. The Messages API requires `max_tokens`, so a request can
 * never omit the field; this value is the same conservative cap the gateway
 * adapter applies to undeclared models.
 */
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 8192

/** Request modalities applied to a model that declares none; the Messages API accepts images natively. */
export const ANTHROPIC_DEFAULT_INPUT: ('text' | 'image')[] = ['text', 'image']

/**
 * Request-version bounds for an image sent inline as base64: the 1.15-megapixel
 * recommendation from the Anthropic vision guide (better time-to-first-token at
 * no quality loss) and a byte bound that stays under the API's 5 MB per-image
 * limit even after base64 inflation.
 */
export const ANTHROPIC_IMAGE_REQUEST_POLICY = { maxPixels: 1_150_000, maxBytes: 3_500_000 } as const

/** One model a route serves, as declared for the route. Every field but the id is optional. */
export interface AnthropicModelProfile {
  /** Model id sent on the wire and shown in the picker. */
  id: string
  /** Human-readable name; the id stands in when absent. */
  name?: string
  /** Combined request and response capacity in tokens. */
  contextWindow?: number
  /** Per-request output cap applied when a caller names none. */
  maxTokens?: number
  /** Accepted request modalities; text and image when absent. */
  input?: ('text' | 'image')[]
}

/** One Anthropic-compatible endpoint a route points at. */
export interface AnthropicRoute {
  /** Endpoint base address, ending at the version segment (requests append `/messages`). */
  baseURL: string
  /** Route name shown in selectors; the route id stands in when absent. */
  displayName?: string
  /** Extra headers merged into every request. */
  headers?: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs: number
  /** Declared models, in picker order. */
  models?: readonly AnthropicModelProfile[]
  /** Retry policy this route owns; the registry captures it at registration. */
  retryPolicy?: RetryPolicyConfig
}

/** The endpoint facts one request dispatch reads from its route. */
export interface AnthropicEndpoint {
  /** Endpoint base address, ending at the version segment. */
  baseURL: string
  /** Extra headers merged into every request. */
  headers?: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs: number
  /** Prompt-cache breakpoint policy; `'auto'` (the default) applies stable-prefix breakpoints. */
  cachePolicy?: 'auto' | 'off'
}
