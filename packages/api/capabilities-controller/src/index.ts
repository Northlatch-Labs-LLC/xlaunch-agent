/**
 * Capability management Remotes: the Host side of the Settings pages that
 * manage what the harness can do. Each capability is its own service with its
 * own Remote namespace; this entry mounts them together so a composition adds
 * one row.
 *
 * @module @xlaunch/api-capabilities-controller
 */

import type { Context } from '@xlaunch/cordis'
import { McpServersController } from './mcp-servers.ts'

export type * from './types.ts'
export {
  assertServiceableMcpServers, MCP_SERVERS_SETTINGS_NAMESPACE, McpServersController, McpServersSettingsSchema,
} from './mcp-servers.ts'
export type { McpServersSettings } from './mcp-servers.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'api-capabilities-controller'

/** Services every capability service needs; each declares its own beyond these. */
export const inject = ['typert']

/**
 * Mount every capability management service.
 * @param ctx - Host context.
 */
export function apply(ctx: Context): void {
  ctx.plugin(McpServersController)
}
