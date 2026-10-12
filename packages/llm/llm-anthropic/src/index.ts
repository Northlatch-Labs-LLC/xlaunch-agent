/**
 * `@xlaunch/llm-anthropic` — the native Anthropic Messages adapter behind the
 * Xlaunch LLM seam.
 *
 * The package carries the `anthropic-messages` wire protocol: request
 * serialization (system slot, tool calls, images), server-sent-event stream
 * translation (text, thinking, and tool-use blocks; stop reasons; usage), and
 * refusal mapping, plus {@link AnthropicAdapter}, a full `LlmAdapter`
 * implementation any composition can register routes with.
 *
 * Routes that name the protocol in the `llm-gateway` settings are served by
 * the gateway adapter through the same translation: declare a route under
 * `llm-gateway.providers` with `api: anthropic-messages`, an endpoint base
 * address ending at the version segment, and a credential reference:
 *
 *     llm-gateway:
 *       providers:
 *         claude-direct:
 *           api: anthropic-messages
 *           displayName: Claude (direct)
 *           baseURL: https://api.anthropic.com/v1
 *           apiKeyEnv: ANTHROPIC_API_KEY
 *           models:
 *             - id: claude-sonnet-4-5
 *               contextWindow: 200000
 *
 * @module @xlaunch/llm-anthropic
 */

export { AnthropicAdapter, resolveAnthropicModel } from './adapter.ts'
export type { AnthropicAdapterDeps } from './adapter.ts'
export {
  ANTHROPIC_API_VERSION,
  ANTHROPIC_DEFAULT_CONTEXT_WINDOW,
  ANTHROPIC_DEFAULT_INPUT,
  ANTHROPIC_DEFAULT_MAX_TOKENS,
  ANTHROPIC_IMAGE_REQUEST_POLICY,
  ANTHROPIC_PROTOCOL,
} from './protocol.ts'
export type {
  AnthropicEndpoint,
  AnthropicModelProfile,
  AnthropicRoute,
} from './protocol.ts'
export { anthropicRequestBody, anthropicMessagesUrl } from './request.ts'
export { streamAnthropicCall } from './stream.ts'
