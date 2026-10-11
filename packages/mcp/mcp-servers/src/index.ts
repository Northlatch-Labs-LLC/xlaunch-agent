/**
 * Host manager for the user's MCP servers: one row mounts the service that
 * keeps one `@xlaunch/mcp-client` instance per enabled entry of the
 * `mcp-servers` settings section. Dormant with an empty section — zero
 * connections, zero tools — so every base-backed profile can carry it.
 *
 * Namespace plugin (named exports, no default export).
 *
 * @module @xlaunch/mcp-servers
 */

import type { Context } from '@xlaunch/cordis'
import { McpServersController } from './mcp-servers.ts'

export type {
  McpServerStatusValue, McpServerValue, McpServersStatusValue,
} from './types.ts'
export type { ConnectionStatus } from '@xlaunch/mcp-client'
export {
  assertServiceableMcpServers, MCP_SERVERS_SETTINGS_NAMESPACE, McpServersController, McpServersSettingsSchema,
} from './mcp-servers.ts'
export type { McpServerEntry, McpServersSettings } from './mcp-servers.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'mcp-servers'

/** Services every mounted service of this row needs. */
export const inject = ['typert', 'tools']

/**
 * Mount the managed MCP servers service.
 * @param ctx - Host context whose tool registry the managed servers register into.
 */
export function apply(ctx: Context): void {
  ctx.plugin(McpServersController)
}
