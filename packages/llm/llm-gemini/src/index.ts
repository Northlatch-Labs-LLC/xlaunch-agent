/**
 * `@xlaunch/llm-gemini` — the native Gemini adapter behind the Xlaunch LLM
 * seam.
 *
 * The package carries the `gemini` wire protocol: request serialization
 * (system instruction, tool calls, images), server-sent-event stream
 * translation (text, thought, and function-call parts; finish reasons; usage
 * metadata), and refusal mapping, plus {@link GeminiAdapter}, a full
 * `LlmAdapter` implementation any composition can register routes with.
 *
 * Routes that name the protocol in the `llm-gateway` settings are served by
 * the gateway adapter through the same translation: declare a route under
 * `llm-gateway.providers` with `api: gemini`, an endpoint base address
 * ending at the version segment, and a credential reference:
 *
 *     llm-gateway:
 *       providers:
 *         gemini-direct:
 *           api: gemini
 *           displayName: Gemini (direct)
 *           baseURL: https://generativelanguage.googleapis.com/v1beta
 *           apiKeyEnv: GEMINI_API_KEY
 *           models:
 *             - id: gemini-2.5-flash
 *               contextWindow: 1000000
 *
 * @module @xlaunch/llm-gemini
 */

export { GeminiAdapter, resolveGeminiModel } from './adapter.ts'
export type { GeminiAdapterDeps } from './adapter.ts'
export {
  GEMINI_DEFAULT_CONTEXT_WINDOW,
  GEMINI_DEFAULT_INPUT,
  GEMINI_DEFAULT_MAX_TOKENS,
  GEMINI_IMAGE_REQUEST_POLICY,
  GEMINI_PROTOCOL,
  GEMINI_SYNTHETIC_CALL_PREFIX,
} from './protocol.ts'
export type {
  GeminiEndpoint,
  GeminiModelProfile,
  GeminiRoute,
} from './protocol.ts'
export { geminiRequestBody, geminiStreamUrl } from './request.ts'
export { streamGeminiCall } from './stream.ts'
