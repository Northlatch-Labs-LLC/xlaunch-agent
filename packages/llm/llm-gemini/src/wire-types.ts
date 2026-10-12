/**
 * The Gemini generateContent wire shapes this adapter reads and writes.
 * Field names are the camelCase JSON forms the API accepts. Fields the
 * adapter does not act on are omitted; every response field is
 * optional-tolerant so an endpoint adding fields stays readable, and values
 * are narrowed at use.
 *
 * @module @xlaunch/llm-gemini/wire-types
 */

/**
 * One content part of a request. A part carries exactly one data field
 * (`text`, `inlineData`, `functionCall`, or `functionResponse`); the union
 * keeps them apart at the type level. A `functionCall` part may additionally
 * carry the call's reasoning-state signature, which the generateContent
 * schema defines on the Part — a sibling of `functionCall`, never a field of
 * the call object itself.
 */
export type WireRequestPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | {
    functionCall: { id?: string; name: string; args: Record<string, unknown> }
    /** The part's reasoning-state signature, resent exactly as received. */
    thoughtSignature?: string
  }
  | { functionResponse: { id?: string; name: string; response: Record<string, unknown> } }

/**
 * One request content. Consecutive same-role contents are combined by the
 * adapter, because the harness can emit adjacent user messages and the
 * `contents` array is one flat conversation history.
 */
export interface WireRequestContent {
  role: 'user' | 'model'
  parts: WireRequestPart[]
}

/**
 * One tool declaration. `parametersJsonSchema` is the field that takes a
 * harness JSON Schema whole; the alternative `parameters` field only accepts
 * the OpenAPI-3.0 subset, and a declaration would have to be translated.
 */
export interface WireFunctionDeclaration {
  name: string
  description: string
  parametersJsonSchema: Record<string, unknown>
}

/** One tool group of a request. */
export interface WireRequestTool {
  functionDeclarations: WireFunctionDeclaration[]
}

/** The usage accounting one streamed chunk carries. Counts are cumulative; the last chunk read wins. */
export interface WireUsageMetadata {
  /**
   * Tokens of the effective prompt. Gemini reports this count *including*
   * `cachedContentTokenCount` — the opposite of the harness convention, where
   * input excludes cache reads — so the adapter subtracts.
   */
  promptTokenCount?: unknown
  /** Tokens the response candidates produced. */
  candidatesTokenCount?: unknown
  /** Tokens of thought content, when thinking was produced. */
  thoughtsTokenCount?: unknown
  /** Prompt tokens served from cache; included in `promptTokenCount`. */
  cachedContentTokenCount?: unknown
  /** The provider's own prompt + thoughts + candidates total. */
  totalTokenCount?: unknown
}

/** One streamed response part, narrowed at use. */
export interface WirePart {
  /** Text of the part; with `thought: true` it is thinking content. */
  text?: unknown
  /** Whether the part carries thought (reasoning) content. */
  thought?: unknown
  /**
   * Reasoning-state signature bound to this part. Gemini requires the
   * signature of a function call to accompany the replayed call in a later
   * request, so it is carried on the harness tool call and resent verbatim.
   */
  thoughtSignature?: unknown
  /** An inline blob; request images use the same shape. */
  inlineData?: unknown
  /** A complete function invocation; `args` arrives whole, never streamed. */
  functionCall?: { id?: unknown; name?: unknown; args?: unknown }
  /** A function result; request-only. */
  functionResponse?: unknown
}

/** One candidate of a streamed chunk. */
export interface WireCandidate {
  content?: {
    parts?: WirePart[]
    role?: unknown
  }
  /** Why generation ended; present on the final chunk's candidate. */
  finishReason?: unknown
  /** Provider detail for the finish reason; the harness has no slot for it. */
  finishMessage?: unknown
}

/** One decoded server-sent event payload — a whole `GenerateContentResponse`. */
export interface WireChunk {
  candidates?: WireCandidate[]
  usageMetadata?: WireUsageMetadata
  /** Set when the prompt was refused before generation; a blocked prompt sends no candidates. */
  promptFeedback?: { blockReason?: unknown }
  /** The Google RPC error shape, in band on a failing stream; narrowed at use. */
  error?: unknown
}
