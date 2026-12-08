/**
 * Request serialization: one assembled harness request projected onto the
 * Gemini generateContent request body. The system slot folds into the
 * `systemInstruction` content, tool results replay as `functionResponse`
 * parts inside user-role contents, and assistant tool calls replay as
 * `functionCall` parts. Consecutive same-role contents are combined into one,
 * because the `contents` array is one flat conversation history and the
 * harness can emit adjacent user messages.
 *
 * @module @xlaunch/llm-gemini/request
 */

import type { AttachmentStore, ImageAttachmentRef } from '@xlaunch/attachment'
import { blocksToText, errorChain, LlmError } from '@xlaunch/llm'
import type { ContentBlock, GenerateOptions, Message, ToolSchema } from '@xlaunch/llm'
import {
  GEMINI_DEFAULT_MAX_TOKENS,
  GEMINI_IMAGE_REQUEST_POLICY,
  GEMINI_SYNTHETIC_CALL_PREFIX,
} from './protocol.ts'
import type { GeminiEndpoint, GeminiModelProfile } from './protocol.ts'
import type { WireFunctionDeclaration, WireRequestContent, WireRequestPart } from './wire-types.ts'

/**
 * Read one request image and encode it as an inline data part.
 * @param store - the mounted attachment store.
 * @param ref - the durable normalized image reference.
 * @param signal - cancellation for the read.
 * @returns the inline base64 part of the request version.
 */
async function imageSource(
  store: AttachmentStore,
  ref: ImageAttachmentRef,
  signal: AbortSignal | undefined,
): Promise<Extract<WireRequestPart, { inlineData: unknown }>> {
  const version = await store.readImageRequest(ref, GEMINI_IMAGE_REQUEST_POLICY, signal)
  return {
    inlineData: {
      mimeType: version.mediaType,
      data: Buffer.from(version.data).toString('base64'),
    },
  }
}

/**
 * Decode one replayed tool call's raw JSON arguments into the object the
 * `functionCall` part requires. An empty string is the empty argument object;
 * a non-object answer cannot be sent, because the field is an object on the
 * wire and fabricating one would change the call the model made.
 * @param name - the called tool's name, for the diagnostic.
 * @param args - the raw JSON string the call carries.
 * @returns the parsed argument object.
 * @throws LlmError with code `INVALID_REQUEST` when the arguments do not parse to an object.
 */
function functionCallArgs(name: string, args: string): Record<string, unknown> {
  const trimmed = args.trim()
  if (trimmed.length === 0) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (error) {
    throw new LlmError(
      `replayed tool call "${name}" carries arguments that are not valid JSON: ${errorChain(error)}`,
      'INVALID_REQUEST',
      { cause: error },
    )
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new LlmError(`replayed tool call "${name}" carries non-object arguments`, 'INVALID_REQUEST')
  }
  return parsed as Record<string, unknown>
}

/**
 * Whether a tool-call id was synthesized by this adapter rather than produced
 * by the model: synthetic ids carry the adapter's prefix and are omitted
 * again on replay, because Gemini keys a response to a call by name when the
 * call arrived without an id.
 * @param id - the harness tool-call id.
 * @returns whether the id is this adapter's synthetic stand-in.
 */
function isSyntheticCallId(id: string): boolean {
  return id.startsWith(GEMINI_SYNTHETIC_CALL_PREFIX)
}

/**
 * Index every tool call in the request by id, so a tool result can name the
 * function it answers: Gemini's `functionResponse` carries the function
 * name, but a harness tool result only references the call id.
 * @param messages - the assembled request's messages.
 * @returns call id to function name, first declaration wins.
 */
function toolNameIndex(messages: readonly Message[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const message of messages) {
    for (const block of message.content) {
      if (block.type === 'tool-call') names.set(String(block.id), block.name)
    }
  }
  return names
}

/**
 * Project the content blocks of one message onto wire parts. Tool calls
 * become `functionCall` parts; tool results become `functionResponse` parts
 * in the surrounding user content, with the function name recovered from the
 * call earlier in the request. Reasoning is not replayed, files never reach
 * an adapter — request assembly projects them to handle text first — and
 * Gemini carries no error flag on a function response, so an errored
 * result's text stands as the model wrote it.
 * @param blocks - the message's model-facing blocks.
 * @param callNames - the id-to-name index of every tool call in the request.
 * @param attachments - the mounted attachment store, when one is mounted.
 * @param signal - cancellation for image reads.
 * @returns the wire parts, in order.
 */
async function projectParts(
  blocks: readonly ContentBlock[],
  callNames: Map<string, string>,
  attachments: () => AttachmentStore | undefined,
  signal: AbortSignal | undefined,
): Promise<WireRequestPart[]> {
  const parts: WireRequestPart[] = []
  for (const block of blocks) {
    switch (block.type) {
      case 'text':
        if (block.text.length > 0) parts.push({ text: block.text })
        break
      case 'image': {
        const store = attachments()
        if (store === undefined) {
          throw new LlmError('no attachment store is mounted, so an image cannot be sent', 'INVALID_REQUEST')
        }
        parts.push(await imageSource(store, block.attachment, signal))
        break
      }
      case 'tool-call': {
        const id = String(block.id)
        const declaredId = isSyntheticCallId(id) ? undefined : id
        // A signed call must reach the replay with the signature the model
        // gave it, as a sibling of the call on the part: the generateContent
        // schema defines thoughtSignature on the Part, not inside
        // FunctionCall, and Gemini refuses a request whose signed call
        // returns unsigned.
        parts.push({
          functionCall: {
            ...declaredId === undefined ? {} : { id: declaredId },
            name: block.name,
            args: functionCallArgs(block.name, block.arguments),
          },
          ...block.thoughtSignature === undefined ? {} : { thoughtSignature: block.thoughtSignature },
        })
        break
      }
      case 'tool-result': {
        const id = String(block.toolCallId)
        const name = callNames.get(id)
        if (name === undefined) {
          throw new LlmError(
            `tool result references tool call "${id}", which no tool call in this request declares`,
            'INVALID_REQUEST',
          )
        }
        const declaredId = isSyntheticCallId(id) ? undefined : id
        const text = blocksToText(block.content)
        parts.push({
          functionResponse: {
            ...declaredId === undefined ? {} : { id: declaredId },
            name,
            response: text.length > 0 ? { output: text } : {},
          },
        })
        break
      }
      default:
        // Reasoning is not replayed to the provider; files were projected to
        // text before an adapter saw them.
        break
    }
  }
  return parts
}

/**
 * Project tool schemas onto the wire shape.
 * @param tools - harness tool schemas.
 * @returns the provider `tools` array.
 */
function wireTools(tools: readonly ToolSchema[]): WireFunctionDeclaration[] {
  return tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    parametersJsonSchema: tool.parameters,
  }))
}

/**
 * Build the complete request body for one call.
 * @param options - the assembled request.
 * @param profile - the configured model profile, when the model is a declared one.
 * @param attachments - the mounted attachment store, when one is mounted.
 * @returns the JSON body to POST.
 */
export async function geminiRequestBody(
  options: GenerateOptions,
  profile: GeminiModelProfile | undefined,
  attachments: () => AttachmentStore | undefined,
): Promise<Record<string, unknown>> {
  if (options.reasoningEffort !== undefined) {
    // The runtime refuses an effort no adapter advertised before dispatch;
    // this guard keeps a hand-built call from silently dropping one too.
    throw new LlmError(
      `the gemini wire carries no reasoning-effort field, so effort "${options.reasoningEffort}" cannot be honored`,
      'UNSUPPORTED_OPTION',
    )
  }
  const system: string[] = []
  if (options.system !== undefined && options.system.length > 0) system.push(options.system)
  const callNames = toolNameIndex(options.messages)
  const contents: WireRequestContent[] = []
  for (const message of options.messages) {
    // A system-role message moves into the top-level systemInstruction
    // content: the conversation history has no system role. Its text keeps
    // its relative order among the other system contributions.
    if (message.role === 'system') {
      const text = blocksToText(message.content)
      if (text.length > 0) system.push(text)
      continue
    }
    const role = message.role === 'assistant' ? 'model' : 'user'
    const parts = await projectParts(message.content, callNames, attachments, options.signal)
    if (parts.length === 0) continue
    const last = contents.at(-1)
    // Adjacent same-role messages share one content, so the flat history
    // never carries a role twice in a row.
    if (last !== undefined && last.role === role) last.parts.push(...parts)
    else contents.push({ role, parts })
  }
  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      maxOutputTokens: options.maxTokens ?? profile?.maxTokens ?? GEMINI_DEFAULT_MAX_TOKENS,
      ...options.temperature === undefined ? {} : { temperature: options.temperature },
      ...options.stop === undefined || options.stop.length === 0 ? {} : { stopSequences: options.stop },
    },
  }
  if (system.length > 0) body.systemInstruction = { parts: [{ text: system.join('\n\n') }] }
  if (options.tools !== undefined && options.tools.length > 0) body.tools = [{ functionDeclarations: wireTools(options.tools) }]
  return body
}

/**
 * The endpoint path one call posts to, appended to the route's base address.
 * The model id is a path segment, and streaming is the same generateContent
 * resource asked to answer as server-sent events.
 * @param endpoint - the endpoint facts of the route.
 * @param model - the exact model id.
 * @returns the request URL.
 */
export function geminiStreamUrl(endpoint: GeminiEndpoint, model: string): string {
  let end = endpoint.baseURL.length
  while (endpoint.baseURL[end - 1] === '/') end -= 1
  return `${endpoint.baseURL.slice(0, end)}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
}
