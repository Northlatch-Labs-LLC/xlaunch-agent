/**
 * Host owner of the user's MCP servers: the `mcp-servers` settings section is
 * the list, and this service keeps one mounted `@xlaunch/mcp-client` instance
 * per entry in step with it.
 *
 * A composition row can still mount a server the deployment always wants; this
 * service manages only the servers a person added in Settings, so the two can
 * never fight over one instance. Reconciliation is by value: an entry whose
 * configuration is unchanged keeps its connection, a changed one is remounted,
 * a removed one is disposed, which unregisters its tools.
 *
 * @module @xlaunch/api-capabilities-controller/mcp-servers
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

/** The `mcp-servers` settings section. */
export interface McpServersSettings {
  /** One entry per server, in the order the user listed them. */
  readonly servers: McpServerConfig[]
}

/** Schema of the `mcp-servers` settings section; each entry is an `@xlaunch/mcp-client` configuration. */
export const McpServersSettingsSchema = z.object({
  servers: z.array(mcpClient.Config).default([]),
}) as unknown as z<McpServersSettings>

/**
 * Reject a server list the manager could not mount. The mcp-client schema
 * validates each entry; uniqueness across entries is a property of the list.
 * @param settings - the resolved section, schema-valid by construction.
 * @throws {TypeError} naming the duplicated server.
 */
export function assertServiceableMcpServers(settings: McpServersSettings): void {
  const seen = new Set<string>()
  for (const server of settings.servers) {
    if (seen.has(server.serverName)) {
      throw new TypeError(`mcp-servers.servers lists "${server.serverName}" twice; a server name is a tool namespace and must be unique`)
    }
    seen.add(server.serverName)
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
   * Report every configured server with its live connection state.
   * @returns the servers in their configured order.
   */
  @Remote
  // oxlint-disable-next-line typescript/require-await -- the @Remote contract hands the caller a promise; this body is synchronous
  async status(): Promise<McpServersStatusValue> {
    const servers: McpServerValue[] = []
    for (const config of this.source().servers) {
      const managed = this.managed.get(config.serverName)
      // Every configured entry is mounted by reconcile before a read can see
      // it; a missing one would be a bookkeeping fault, reported as such
      // rather than shown as a healthy-looking placeholder.
      servers.push({
        serverName: config.serverName,
        transport: config.transport,
        target: targetOf(config),
        status: managed?.status
          ?? { phase: 'stopped', reason: 'mount-failed', error: 'the server is configured but was never mounted' },
      })
    }
    return { servers }
  }

  /** Bring the mounted servers in step with the settings section. */
  private reconcile(): void {
    const wanted = new Map(this.source().servers.map(config => [config.serverName, config]))
    for (const [serverName, managed] of this.managed) {
      const config = wanted.get(serverName)
      if (config !== undefined && JSON.stringify(config) === managed.fingerprint) continue
      managed.dispose()
      this.managed.delete(serverName)
    }
    for (const [serverName, config] of wanted) {
      if (!this.managed.has(serverName)) this.mount(config)
    }
    this.ctx.emit('mcp-servers/change')
  }

  private mount(config: McpServerConfig): void {
    const managed: ManagedServer = {
      fingerprint: JSON.stringify(config),
      config,
      status: { phase: 'connecting', attempt: 1 },
      dispose: () => {},
    }
    this.managed.set(config.serverName, managed)
    try {
      const fiber = this.ctx.plugin(mcpClient, config)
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
