/**
 * The Anthropic Messages wire shapes this adapter reads and writes. Fields the
 * adapter does not act on are omitted; every field is optional-tolerant so an
 * endpoint adding fields stays readable, and values are narrowed at use.
 *
 * @module @xlaunch/llm-anthropic/wire-types
 */

/** One content block of a request message. */
export type WireRequestBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content?: string | WireToolResultBlock[]; is_error?: true }

/**
 * One block of a `tool_result` content array. The API accepts text and image
 * blocks there, so a tool result's images ride inside it natively instead of
 * being dropped.
 */
export type WireToolResultBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }

/** One request message. Consecutive same-role messages are legal; the API combines them. */
export interface WireRequestMessage {
  role: 'user' | 'assistant'
  content: WireRequestBlock[]
}

/** One tool definition of a request. */
export interface WireToolDefinition {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

/** The usage block an event carries. Anthropic's counts are disjoint: `input_tokens` excludes cached tokens. */
export interface WireUsage {
  input_tokens?: number
  output_tokens?: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}

/** One content block of a streamed response, as announced by `content_block_start`. */
export type WireResponseBlock =
  | { type: 'text'; text?: string }
  | { type: 'thinking'; thinking?: string }
  | { type: 'redacted_thinking'; data?: string }
  | { type: 'tool_use'; id?: string; name?: string; input?: unknown }

/** One `content_block_delta` payload, discriminated by `delta.type`. */
export interface WireDelta {
  type?: unknown
  text?: unknown
  thinking?: unknown
  signature?: unknown
  partial_json?: unknown
}

/** One decoded server-sent event payload; `type` selects the handler. */
export interface WireEvent {
  type?: unknown
  message?: {
    usage?: WireUsage
  }
  index?: unknown
  content_block?: unknown
  delta?: WireDelta & {
    stop_reason?: unknown
  }
  usage?: WireUsage
  error?: {
    type?: unknown
    message?: unknown
  }
}
