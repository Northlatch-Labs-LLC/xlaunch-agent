/**
 * The protocol identity and connection facts of the Gemini generateContent
 * wire: the id routes are declared under, the endpoint shape every request
 * posts to, and the capacities applied when a model profile declares none.
 * Facts verified against the Gemini API reference
 * (ai.google.dev/api/generate-content: endpoint, contents, parts, finish
 * reasons, usage metadata) and the vision guide's inline-request bounds.
 *
 * @module @xlaunch/llm-gemini/protocol
 */

import type { RetryPolicyConfig } from '@xlaunch/llm'

/** The protocol id a route declares to be served through this wire. */
export const GEMINI_PROTOCOL = 'gemini'

/**
 * Combined request and response capacity applied to a model that declares
 * none: the 1M-token context window of the current Gemini model generation.
 */
export const GEMINI_DEFAULT_CONTEXT_WINDOW = 1_000_000

/**
 * Per-request output cap applied when neither the caller nor the model
 * profile names one (`generationConfig.maxOutputTokens`). The field is
 * optional on the wire, but an unset cap lets the endpoint pick a model
 * default the harness budget never saw, so this adapter always sends one —
 * the same conservative cap the other adapters apply to undeclared models.
 */
export const GEMINI_DEFAULT_MAX_TOKENS = 8192

/** Request modalities applied to a model that declares none; inline images are native parts. */
export const GEMINI_DEFAULT_INPUT: ('text' | 'image')[] = ['text', 'image']

/**
 * Request-version bounds for an image sent inline as base64: a pixel bound at
 * the API's own resize ceiling (images are downscaled to at most 3072×3072,
 * so more pixels are bytes wasted) and a byte bound that keeps one image well
 * under the vision guide's 20 MB total inline-request ceiling even after
 * base64 inflation.
 */
export const GEMINI_IMAGE_REQUEST_POLICY = { maxPixels: 9_437_184, maxBytes: 7_000_000 } as const

/**
 * Prefix of the tool-call id this adapter synthesizes when a streamed
 * `functionCall` part arrives without one. Gemini keys a `functionResponse`
 * to its call by name when the call carried no id, so a synthesized id —
 * recognizable by this prefix — is omitted again on replay rather than sent
 * back as if the model had produced it.
 */
export const GEMINI_SYNTHETIC_CALL_PREFIX = 'gemini-fc-'

/** One model a route serves, as declared for the route. Every field but the id is optional. */
export interface GeminiModelProfile {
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

/** One Gemini-compatible endpoint a route points at. */
export interface GeminiRoute {
  /**
   * Endpoint base address, ending at the version segment (requests append
   * `/models/{model}:streamGenerateContent?alt=sse`).
   */
  baseURL: string
  /** Route name shown in selectors; the route id stands in when absent. */
  displayName?: string
  /** Extra headers merged into every request. */
  headers?: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs: number
  /** Declared models, in picker order. */
  models?: readonly GeminiModelProfile[]
  /** Retry policy this route owns; the registry captures it at registration. */
  retryPolicy?: RetryPolicyConfig
}

/** The endpoint facts one request dispatch reads from its route. */
export interface GeminiEndpoint {
  /** Endpoint base address, ending at the version segment. */
  baseURL: string
  /** Extra headers merged into every request. */
  headers?: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs: number
}
