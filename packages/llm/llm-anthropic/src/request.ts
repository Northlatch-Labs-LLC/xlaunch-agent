/**
 * Request serialization: one assembled harness request projected onto the
 * Anthropic Messages request body. The system slot folds into the top-level
 * `system` field, tool results become `tool_result` blocks inside user-role
 * messages, and assistant tool calls replay as `tool_use` blocks.
 *
 * @module @xlaunch/llm-anthropic/request
 */

import type { AttachmentStore, ImageAttachmentRef } from '@xlaunch/attachment'
import { blocksToText, contentHasImage, errorChain, LlmError } from '@xlaunch/llm'
import type { ContentBlock, GenerateOptions, ToolSchema } from '@xlaunch/llm'
import { ANTHROPIC_DEFAULT_MAX_TOKENS, ANTHROPIC_IMAGE_REQUEST_POLICY } from './protocol.ts'
import type { AnthropicEndpoint, AnthropicModelProfile } from './protocol.ts'
import type { WireRequestBlock, WireRequestMessage, WireToolDefinition, WireToolResultBlock } from './wire-types.ts'

/**
 * Read one request image and encode it as an inline base64 source block.
 * @param store - the mounted attachment store.
 * @param ref - the durable normalized image reference.
 * @param signal - cancellation for the read.
 * @returns the base64 source of the request version.
 */
async function imageSource(
  store: AttachmentStore,
  ref: ImageAttachmentRef,
  signal: AbortSignal | undefined,
): Promise<{ type: 'base64'; media_type: string; data: string }> {
  const version = await store.readImageRequest(ref, ANTHROPIC_IMAGE_REQUEST_POLICY, signal)
  return {
    type: 'base64',
    media_type: version.mediaType,
    data: Buffer.from(version.data).toString('base64'),
  }
}

/**
 * Decode one stored tool call's raw JSON arguments into the object the
 * `tool_use` block requires. An empty string is the empty argument object; a
 * non-object answer cannot be sent, because the field is typed as an object on
 * the wire and fabricating one would change the call the model made.
 * @param name - the called tool's name, for the diagnostic.
 * @param args - the raw JSON string the model produced.
 * @returns the parsed argument object.
 * @throws LlmError with code `INVALID_REQUEST` when the arguments do not parse to an object.
 */
function toolUseInput(name: string, args: string): Record<string, unknown> {
  if (args.trim().length === 0) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(args)
  } catch (error) {
    throw new LlmError(
      `assistant tool call "${name}" carries arguments that do not parse as JSON: ${errorChain(error)}`,
      'INVALID_REQUEST',
      { cause: error },
    )
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new LlmError(`assistant tool call "${name}" carries non-object arguments`, 'INVALID_REQUEST')
  }
  return parsed as Record<string, unknown>
}

/**
 * Project tool schemas onto the wire shape.
 * @param tools - harness tool schemas.
 * @returns the provider `tools` array.
 */
function wireTools(tools: readonly ToolSchema[]): WireToolDefinition[] {
  return tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters,
  }))
}

/**
 * Project one tool result's nested blocks onto the `tool_result` content
 * array, which carries text and images natively. Text is kept in order, nested
 * tool results flatten recursively, images become native blocks read under the
 * request-image policy, and reasoning is not replayed.
 * @param blocks - the tool result's model-facing blocks.
 * @param attachments - the mounted attachment store, when one is mounted.
 * @param signal - cancellation for image reads.
 * @returns the content-array blocks, in order.
 */
async function wireToolResultBlocks(
  blocks: readonly ContentBlock[],
  attachments: () => AttachmentStore | undefined,
  signal: AbortSignal | undefined,
): Promise<WireToolResultBlock[]> {
  const wire: WireToolResultBlock[] = []
  for (const block of blocks) {
    if (block.type === 'text') {
      if (block.text.length > 0) wire.push({ type: 'text', text: block.text })
    } else if (block.type === 'tool-result') {
      wire.push(...await wireToolResultBlocks(block.content, attachments, signal))
    } else if (block.type === 'image') {
      const store = attachments()
      if (store === undefined) {
        throw new LlmError('no attachment store is mounted, so an image cannot be sent', 'INVALID_REQUEST')
      }
      wire.push({ type: 'image', source: await imageSource(store, block.attachment, signal) })
    }
  }
  return wire
}

/**
 * Project the content blocks of one user-role or assistant-role message onto
 * wire blocks. Tool results become `tool_result` blocks (Anthropic carries
 * them inside user messages, not a separate role), keeping images that cannot
 * ride the string form in the content array the API accepts; assistant tool
 * calls become `tool_use` blocks; reasoning is not replayed, and files never
 * reach an adapter — request assembly projects them to handle text first.
 * @param blocks - the message's model-facing blocks.
 * @param attachments - the mounted attachment store, when one is mounted.
 * @param signal - cancellation for image reads.
 * @returns the wire blocks, in order.
 */
async function projectBlocks(
  blocks: readonly ContentBlock[],
  attachments: () => AttachmentStore | undefined,
  signal: AbortSignal | undefined,
): Promise<WireRequestBlock[]> {
  const wire: WireRequestBlock[] = []
  for (const block of blocks) {
    switch (block.type) {
      case 'text':
        if (block.text.length > 0) wire.push({ type: 'text', text: block.text })
        break
      case 'image': {
        const store = attachments()
        if (store === undefined) {
          throw new LlmError('no attachment store is mounted, so an image cannot be sent', 'INVALID_REQUEST')
        }
        wire.push({ type: 'image', source: await imageSource(store, block.attachment, signal) })
        break
      }
      case 'tool-call':
        wire.push({
          type: 'tool_use',
          id: String(block.id),
          name: block.name,
          input: toolUseInput(block.name, block.arguments),
        })
        break
      case 'tool-result': {
        // Images cannot ride the string form, so a tool result carrying one
        // sends the content array the API accepts instead of dropping them.
        const content = contentHasImage(block.content)
          ? await wireToolResultBlocks(block.content, attachments, signal)
          : blocksToText(block.content)
        wire.push({
          type: 'tool_result',
          tool_use_id: String(block.toolCallId),
          ...(Array.isArray(content) || content.length > 0 ? { content } : {}),
          ...block.isError === true ? { is_error: true as const } : {},
        })
        break
      }
      default:
        // Reasoning is not replayed to the provider; files were projected to
        // text before an adapter saw them.
        break
    }
  }
  return wire
}

/**
 * The Anthropic prompt-cache breakpoint marker: `type: 'ephemeral'` on the
 * last content block of a cache segment pins that segment's prefix for the
 * provider's TTL.
 */
export const CACHE_BREAKPOINT: { type: 'ephemeral' } = { type: 'ephemeral' }

/**
 * Build the complete request body for one call.
 * @param options - the assembled request.
 * @param profile - the configured model profile, when the model is a declared one.
 * @param attachments - the mounted attachment store, when one is mounted.
 * @param endpoint - the endpoint facts; `cachePolicy` decides breakpoints.
 * @returns the JSON body to POST.
 */
export async function anthropicRequestBody(
  options: GenerateOptions,
  profile: AnthropicModelProfile | undefined,
  attachments: () => AttachmentStore | undefined,
  endpoint?: AnthropicEndpoint,
): Promise<Record<string, unknown>> {
  if (options.reasoningEffort !== undefined) {
    // The runtime refuses an effort no adapter advertised before dispatch;
    // this guard keeps a hand-built call from silently dropping one too.
    throw new LlmError(
      `the anthropic-messages wire carries no reasoning-effort field, so effort "${options.reasoningEffort}" cannot be honored`,
      'UNSUPPORTED_OPTION',
    )
  }
  const system: string[] = []
  if (options.system !== undefined && options.system.length > 0) system.push(options.system)
  const messages: WireRequestMessage[] = []
  for (const message of options.messages) {
    // A system-role message moves into the top-level system field: the
    // Messages API has no system conversation role. Its text keeps its
    // relative order among the other system contributions.
    if (message.role === 'system') {
      const text = blocksToText(message.content)
      if (text.length > 0) system.push(text)
      continue
    }
    const role = message.role === 'assistant' ? 'assistant' : 'user'
    const content = await projectBlocks(message.content, attachments, options.signal)
    if (content.length > 0) messages.push({ role, content })
  }
  const maxTokens = options.maxTokens ?? profile?.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS
  // Cache breakpoints ('auto' policy, the default): pin the stable prefix —
  // system prompt, then tool schemas — and the conversation tail's last
  // tool_result, the pattern that keeps multi-turn tool sessions near the
  // provider's best hit rate. 'off' emits no markers at all.
  // Breakpoints apply only when the route explicitly opts in: an absent
  // endpoint (direct/unit callers) or a route without the field sends the
  // exact pre-existing body shape.
  const cacheAuto = endpoint?.cachePolicy === 'auto'
  const systemText = system.join('\n\n')
  const wireToolList = options.tools !== undefined && options.tools.length > 0 ? wireTools(options.tools) : undefined
  const body: Record<string, unknown> = {
    model: options.model,
    max_tokens: maxTokens,
    stream: true,
    ...(systemText.length === 0 ? {} : {
      system: cacheAuto
        ? [{ type: 'text', text: systemText, cache_control: CACHE_BREAKPOINT }]
        : systemText,
    }),
    messages,
  }
  if (cacheAuto && wireToolList !== undefined && wireToolList.length > 0) {
    // Tool schemas sit after system in the provider's prefix order; the last
    // definition's marker pins the whole tools segment.
    body.tools = wireToolList.map((tool, index) => (
      index === wireToolList.length - 1 ? { ...tool, cache_control: CACHE_BREAKPOINT } : tool
    ))
  } else if (wireToolList !== undefined) {
    body.tools = wireToolList
  }
  if (cacheAuto && messages.length > 0) {
    // Conversation tail: the last message carrying a tool_result pins the
    // turns up to it. Later turns then extend the cached prefix incrementally.
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (message === undefined) continue
      const last = message.content[message.content.length - 1]
      if (last === undefined || last.type !== 'tool_result') continue
      message.content[message.content.length - 1] = {
        ...last,
        cache_control: CACHE_BREAKPOINT,
      } as typeof last
      break
    }
  }
  if (options.temperature !== undefined) body.temperature = options.temperature
  if (options.stop !== undefined && options.stop.length > 0) body.stop_sequences = options.stop
  return body
}

/**
 * The endpoint path one call posts to, appended to the route's base address.
 * @param endpoint - the endpoint facts of the route.
 * @returns the request URL.
 */
export function anthropicMessagesUrl(endpoint: AnthropicEndpoint): string {
  let end = endpoint.baseURL.length
  while (endpoint.baseURL[end - 1] === '/') end -= 1
  return `${endpoint.baseURL.slice(0, end)}/messages`
}
