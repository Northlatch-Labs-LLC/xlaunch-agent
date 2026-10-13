/**
 * Host owner of the user's MCP servers: the `mcp-servers` settings section is
 * the list, and this service keeps one mounted `@xlaunch/mcp-client` instance
 * per enabled entry in step with it.
 *
 * A composition row can still mount a server the deployment always wants; this
 * service manages only the servers a person added in Settings, so the two can
 * never fight over one instance. Reconciliation is by value: an entry whose
 * connection and enabled flag are unchanged keeps its connection, a changed or
 * toggled one is remounted, a removed one is disposed, which unregisters its
 * tools.
 *
 * @module @xlaunch/mcp-servers/mcp-servers
 */

import type { Context } from '@xlaunch/cordis'
import * as mcpClient from '@xlaunch/mcp-client'
import type { Config as McpServerConfig, ConnectionStatus } from '@xlaunch/mcp-client'
import z from '@xlaunch/schemastery'
// Type-only: the optional ctx.settings merge. Without it no server is managed.
import type {} from '@xlaunch/settings'
import { Remote, TypertRemoteService } from '@xlaunch/typert-protocol'
import type { McpServerStatusValue, McpServerValue, McpServersStatusValue } from './types.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the `mcpServers` Remote namespace and the managed MCP mounts. */
    mcpServersController: McpServersController
  }
}

/** Settings namespace holding the user's MCP servers. */
export const MCP_SERVERS_SETTINGS_NAMESPACE = 'mcp-servers'

/**
 * One settings entry: the connection plus whether the server mounts at all.
 * A disabled entry is kept in the document — its connection survives the
 * round-trip — while nothing is mounted for it.
 */
export interface McpServerEntry {
  /** Whether the server mounts; toggling it mounts or disposes the connection. */
  readonly enabled: boolean
  /** The connection: one `@xlaunch/mcp-client` configuration. */
  readonly connection: McpServerConfig
}

/** The `mcp-servers` settings section. */
export interface McpServersSettings {
  /** One entry per server, in the order the user listed them. */
  readonly servers: McpServerEntry[]
}

/** The `mcp-servers` settings section as a user document may spell it. */
export type McpServersSettingsInput = {
  /** One entry per server; every omitted field resolves through the schema. */
  readonly servers?: readonly McpServerEntry[]
}

/**
 * Schema of one entry of the current section grammar: the enable toggle plus
 * the connection, validated and defaulted by the `@xlaunch/mcp-client` schema
 * itself, so the plugin's configuration grammar has exactly one home. The
 * connection is required: an entry without one has no server to mount, and
 * admitting it silently is what left bare legacy entries unmountable.
 */
const McpServerEntrySchema = z.object({
  enabled: z.boolean().default(true),
  connection: mcpClient.Config.required(),
})

/**
 * Admission for one entry as releases before the `enabled`/`connection` wrapper
 * stored it: a bare `@xlaunch/mcp-client` configuration. It normalizes to an
 * enabled entry, so upgrading a 0.2.0-beta.3 settings document reads and mounts
 * the user's servers instead of refusing the section. The wrap runs on every
 * resolve until the surface that writes the section persists the current shape.
 */
const LegacyMcpServerEntrySchema = z.transform(mcpClient.Config.required(), value => ({ enabled: true, connection: value }))

/**
 * Schema of the `mcp-servers` settings section. Each entry pairs the enable
 * toggle with the connection; a legacy bare-configuration entry is admitted and
 * normalized to an enabled entry, which upgrades documents written before the
 * wrapper existed. An entry is required: a `null` list member fails the schema
 * here instead of reaching the manager's validation half-typed.
 */
export const McpServersSettingsSchema = z.object({
  servers: z.array(z.union([McpServerEntrySchema, LegacyMcpServerEntrySchema]).required()).default([]),
}) as unknown as z<McpServersSettingsInput, McpServersSettings>

/**
 * Reject a server list the manager could not mount. The mcp-client schema
 * validates each entry; uniqueness across entries is a property of the list.
 * @param settings - the resolved section, schema-valid by construction.
 * @throws {TypeError} naming the duplicated server.
 */
export function assertServiceableMcpServers(settings: McpServersSettings): void {
  const seen = new Set<string>()
  for (const { connection } of settings.servers) {
    if (seen.has(connection.serverName)) {
      throw new TypeError(`mcp-servers.servers lists "${connection.serverName}" twice; a server name is a tool namespace and must be unique`)
    }
    seen.add(connection.serverName)
  }
}

/** One mounted server. */
interface ManagedServer {
  /** The entry this mount was created from, serialized; a differing value means remount. */
  readonly fingerprint: string
  readonly config: McpServerConfig
  status: McpServerStatusValue
  dispose: () => void
}

/** What a server connects to, without any env or header value. */
function targetOf(config: McpServerConfig): string {
  return config.transport === 'stdio' ? [config.command, ...config.args].join(' ') : config.url
}

/** Host service backing the generated `ctx.remote.mcpServers` namespace. */
export class McpServersController extends TypertRemoteService {
  static inject = ['typert', 'tools']

  // installSection replaces this placeholder before any read; a manager whose
  // settings service never mounts never activates to serve one.
  /* v8 ignore next -- defensive placeholder source, replaced at install */
  private source: () => McpServersSettings = () => ({ servers: [] })
  private readonly managed = new Map<string, ManagedServer>()

  /** @param ctx - Host context whose tool registry the managed servers register into. */
  constructor(ctx: Context) {
    super(ctx, 'mcpServersController', { namespace: 'mcpServers' })
    const entry: McpServersSettings = { servers: [] }
    ctx.on('mcp-client/status', (serverName, status) => { this.record(serverName, status) })
    ctx.inject(['settings'], (settingsCtx) => {
      settingsCtx.settings.installSection(ctx, MCP_SERVERS_SETTINGS_NAMESPACE, McpServersSettingsSchema, entry, {
        validate: assertServiceableMcpServers,
        setSource: (current) => { this.source = current },
        onChange: () => { this.reconcile() },
      })
    })
    ctx.effect(() => () => {
      for (const server of this.managed.values()) server.dispose()
      this.managed.clear()
    }, 'mcp-servers: managed mounts')
  }

  /**
   * Report every configured server with its live connection state, including
   * the disabled ones a toggle must stay reachable through.
   * @returns the servers in their configured order.
   */
  @Remote
  // The promise is the RPC contract; the body itself is synchronous.
  status(): Promise<McpServersStatusValue> {
    const servers: McpServerValue[] = []
    for (const entry of this.source().servers) {
      const { connection } = entry
      const managed = this.managed.get(connection.serverName)
      // A disabled entry owns no mount by design. An enabled entry reports
      // whatever its mount last reported; the mount-failed reason comes from
      // the failed mount itself, never from a missing bookkeeping entry.
      let status: McpServerStatusValue = { phase: 'stopped', reason: 'disabled' }
      if (entry.enabled && managed !== undefined) status = managed.status
      servers.push({
        serverName: connection.serverName,
        transport: connection.transport,
        target: targetOf(connection),
        status,
      })
    }
    return Promise.resolve({ servers })
  }

  /** Bring the mounted servers in step with the settings section. */
  private reconcile(): void {
    const wanted = new Map(this.source().servers.map(entry => [entry.connection.serverName, entry]))
    for (const [serverName, managed] of this.managed) {
      const entry = wanted.get(serverName)
      if (entry !== undefined && entry.enabled && JSON.stringify(entry) === managed.fingerprint) continue
      managed.dispose()
      this.managed.delete(serverName)
    }
    for (const entry of wanted.values()) {
      if (entry.enabled && !this.managed.has(entry.connection.serverName)) this.mount(entry)
    }
    this.ctx.emit('mcp-servers/change')
  }

  private mount(entry: McpServerEntry): void {
    const managed: ManagedServer = {
      fingerprint: JSON.stringify(entry),
      config: entry.connection,
      status: { phase: 'connecting', attempt: 1 },
      dispose: () => {},
    }
    this.managed.set(entry.connection.serverName, managed)
    try {
      // The section value is deep-frozen, and the plugin runtime validates its
      // config through the mcp-client schema, whose dict resolver normalizes in
      // place and would throw on the frozen record. Mount from a detached copy.
      const fiber = this.ctx.plugin(mcpClient, structuredClone(entry.connection))
      managed.dispose = () => { void fiber.dispose() }
    } catch (error: unknown) {
      managed.status = { phase: 'stopped', reason: 'mount-failed', error: String(error) }
    }
  }

  private record(serverName: string, status: ConnectionStatus): void {
    const managed = this.managed.get(serverName)
    // A server mounted by a composition row reports too; it is not this
    // service's to list.
    if (managed === undefined) return
    managed.status = status
    this.ctx.emit('mcp-servers/change')
  }
}

export default McpServersController
