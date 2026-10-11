/**
 * MCP Servers settings section, browser half: the configured servers, their
 * live connection state, the enable toggles, and the add form — over the
 * Host's `mcpServers` Remote and the `mcp-servers` settings scope.
 *
 * The whole plugin mounts under the `remote.mcpServers` injection, so a
 * deployment without the manager registers no trace of the page.
 */
import type { Context as ClientContext } from '@xlaunch/cordis'
// Type-only: the ctx.remote merge and the forwarded-event key face.
import type {} from '@xlaunch/api-remotes/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@xlaunch/client-locale/client'
import type {} from '@xlaunch/client-ui-renderer/client'
// Type-only: the settings shell's SlotMap merge (the 'settings.section' entry)
// and the ctx.settingsScope Context merge.
import type {} from '@xlaunch/client-ui-settings/client'
import { McpServersSection, type McpServersSectionInjected } from './McpServersSection.tsx'
import {
  MCP_SERVERS_NS, McpServersSettingsController, type McpServersSettings, type McpStatusState,
} from './mcp-servers-controller.ts'
import { en, NS, zh, type McpKey } from './locales.ts'

export type { McpServersSectionInjected } from './McpServersSection.tsx'
export type {
  McpServerConnection, McpServerEntry, McpServersSettings, McpServersState, McpStatusState,
} from './mcp-servers-controller.ts'

declare module '@xlaunch/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** The MCP Servers section copy. */
    'settings.mcp': McpKey
  }
}

/**
 * Required services (cordis fiber inject). `remote.mcpServers` is the manager
 * the page steers; without it the plugin never activates.
 */
export const inject = ['slots', 'locale', 'remote', 'remote.mcpServers', 'settingsScope']

/**
 * Register the copy dictionaries and the MCP Servers settings section, wired
 * to the connection states the Host pushes.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-settings-mcp: copy dictionaries')

  const readStatus = async (): Promise<McpStatusState> => {
    const result = await ctx.remote.mcpServers.status()
    if (!result.ok) return { kind: 'failed', message: `${result.error.code}: ${result.error.message}` }
    return { kind: 'ready', servers: result.value.servers }
  }
  const controller = new McpServersSettingsController({
    scope: ctx.settingsScope.bind<McpServersSettings>({ namespace: MCP_SERVERS_NS }),
    readStatus,
  })
  ctx.effect(() => () => { controller.dispose() }, 'ui-settings-mcp: section state')
  // The Host re-emits this on every mount, transition, and reconciliation, so
  // the page converges without polling.
  ctx.effect(
    () => ctx.remote.$on('mcp-servers/change', () => { void controller.reload() }),
    'ui-settings-mcp: server state invalidations',
  )

  // Registration-time text (the nav label thunk) and the section share one
  // bound translate; copy freshness rides the locale revision.
  const t = ctx.locale.bind(NS)
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'mcp-servers',
    order: 35,
    label: () => t('nav'),
    locale: NS,
    inject: (): McpServersSectionInjected => ({
      reload: () => { void controller.reload() },
      add: (entry) => { void controller.add(entry) },
      remove: (serverName) => { void controller.remove(serverName) },
      setEnabled: (serverName, enabled) => { void controller.setEnabled(serverName, enabled) },
      hooks: { mcpServers: controller.state },
    }),
  }, McpServersSection))
}
