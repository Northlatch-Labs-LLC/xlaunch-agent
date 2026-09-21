/**
 * Capability management Remotes: the Host side of the Settings pages that
 * manage what the harness can do. Each capability is its own service with its
 * own Remote namespace; this entry mounts them together so a composition adds
 * one row.
 *
 * @module @xlaunch/api-capabilities-controller
 */

import type { Context } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
import { ComputerUseController } from './computer-use.ts'
import { HooksController } from './hooks.ts'
import { McpServersController } from './mcp-servers.ts'
import { MemoryController } from './memory.ts'
import { PortalSettingsService } from './portal.ts'
import { SubagentProvidersController } from './subagent-providers.ts'
import { UserCommandsController } from './user-commands.ts'

export type * from './types.ts'
export {
  assertServiceableMcpServers, MCP_SERVERS_SETTINGS_NAMESPACE, McpServersController, McpServersSettingsSchema,
} from './mcp-servers.ts'
export type { McpServersSettings } from './mcp-servers.ts'
export {
  assertServiceableHooks, HOOKS_SETTINGS_NAMESPACE, HooksController, HooksSettingsSchema,
} from './hooks.ts'
export type { HookCommandEntry, HookGroupEntry, HooksSettings } from './hooks.ts'
export { ComputerUseController } from './computer-use.ts'
export { MemoryController } from './memory.ts'
export {
  assertServiceablePortal, PORTAL_SETTINGS_NAMESPACE, PORTAL_URL_ENV, PortalSettingsSchema, PortalSettingsService,
} from './portal.ts'
export type { PortalConfig, PortalSettings } from './portal.ts'
export { SubagentProvidersController } from './subagent-providers.ts'
export {
  ARGUMENTS_PLACEHOLDER, assertServiceableUserCommands, expandPrompt, USER_COMMANDS_SETTINGS_NAMESPACE,
  UserCommandsController, UserCommandsSettingsSchema,
} from './user-commands.ts'
export type { UserCommandEntry, UserCommandsSettings } from './user-commands.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'api-capabilities-controller'

/** Services every capability service needs; each declares its own beyond these. */
export const inject = ['typert']

/** What this row takes from the composition. */
export interface CapabilitiesControllerConfig {
  /** The composed product's customer portal address; see {@link PortalConfig}. */
  portalUrl?: string
}

/** Schema of this row's composition entry. */
export const Config: z<CapabilitiesControllerConfig> = z.object({
  portalUrl: z.string().default(''),
})

/**
 * Mount every capability management service.
 * @param ctx - Host context.
 * @param config - the composition's entry; only the portal address is read here.
 */
export function apply(ctx: Context, config: CapabilitiesControllerConfig = {}): void {
  ctx.plugin(McpServersController)
  ctx.plugin(UserCommandsController)
  ctx.plugin(HooksController)
  ctx.plugin(MemoryController)
  ctx.plugin(SubagentProvidersController)
  ctx.plugin(ComputerUseController)
  ctx.plugin(PortalSettingsService, { url: config.portalUrl ?? '' })
}
