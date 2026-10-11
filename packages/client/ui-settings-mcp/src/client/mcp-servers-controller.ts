/**
 * State behind the MCP Servers settings section: the configured servers with
 * their live connection state, and the writes that change the list or toggle
 * one server without deleting its configuration.
 *
 * The list is the `mcp-servers` settings section; the Host mounts and disposes
 * servers as it changes. State comes from a Host read and is never guessed: a
 * read in flight and a failed read are their own states, not an empty list.
 *
 * @module @xlaunch/client-ui-settings-mcp/mcp-servers-controller
 */

import type { HostObservable } from '@xlaunch/client-ui-slots'
import type { SettingsScope } from '@xlaunch/client-ui-settings/client'
import type { McpServerValue } from '@xlaunch/mcp-servers/types'

/**
 * Namespace of the managed MCP servers. Spelled here rather than imported: a
 * client package must not depend on a Host package, and the manager that owns
 * it spells the same value.
 */
export const MCP_SERVERS_NS = 'mcp-servers'

/** One server connection as the settings document stores it; the Host fills every omitted default. */
export type McpServerConnection =
  | {
    transport: 'stdio'
    serverName: string
    command: string
    args?: string[]
    env?: Record<string, string>
    cwd?: string
  }
  | {
    transport: 'streamable-http'
    serverName: string
    url: string
    headers?: Record<string, string>
  }

/** One server entry as the settings document stores it; an omitted `enabled` means on. */
export interface McpServerEntry {
  enabled?: boolean
  connection: McpServerConnection
}

/** The `mcp-servers` section as the Host serves it. */
export interface McpServersSettings {
  servers?: McpServerEntry[]
}

/** The status read. */
export type McpStatusState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly servers: readonly McpServerValue[] }

/** What the section renders. */
export interface McpServersState {
  /** False while the Host does not serve the `mcp-servers` section. */
  readonly available: boolean
  readonly writable: boolean
  readonly status: McpStatusState
  readonly saving: boolean
  /** Name of the server the last add asked for and the Host did not keep. */
  readonly rejected: string | undefined
  /** Resolved enable state per server name; a missing name is off the section entirely. */
  readonly enabledByServer: Readonly<Record<string, boolean>>
}

/** What the controller needs from the client context. */
export interface McpServersSources {
  readonly scope: SettingsScope<McpServersSettings>
  readonly readStatus: () => Promise<McpStatusState>
}

/** Owns the MCP Servers section's state and its write actions. */
export class McpServersSettingsController {
  private readonly listeners = new Set<() => void>()
  private status: McpStatusState = { kind: 'loading' }
  private saving = false
  private rejected: string | undefined
  private generation = 0
  private snapshot: McpServersState
  private readonly offScope: () => void

  /** @param sources - the settings scope and the status read. */
  constructor(private readonly sources: McpServersSources) {
    this.snapshot = this.build()
    this.offScope = sources.scope.subscribe(() => { this.publish() })
    void this.reload()
  }

  /** The observable the section's registration injects. */
  readonly state: HostObservable<McpServersState> = {
    getSnapshot: () => this.snapshot,
    subscribe: (listener) => {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }

  /** Read the server states again; a newer read supersedes this one. */
  async reload(): Promise<void> {
    const generation = ++this.generation
    let next: McpStatusState
    try {
      next = await this.sources.readStatus()
    } catch (error: unknown) {
      next = { kind: 'failed', message: String(error) }
    }
    if (generation !== this.generation) return
    this.status = next
    this.publish()
  }

  /**
   * Add one server to the list, enabled.
   * @param entry - the server as the form built it.
   */
  async add(entry: McpServerConnection): Promise<void> {
    await this.write([...this.entries(), { enabled: true, connection: entry }], entry.serverName)
  }

  /**
   * Remove one server from the list; the Host disposes it and unregisters its tools.
   * @param serverName - the server's namespace.
   */
  async remove(serverName: string): Promise<void> {
    await this.write(this.entries().filter(entry => entry.connection.serverName !== serverName), undefined)
  }

  /**
   * Toggle one server without touching its connection; the Host mounts or
   * disposes it accordingly.
   * @param serverName - the server's namespace.
   * @param enabled - whether the server mounts.
   */
  async setEnabled(serverName: string, enabled: boolean): Promise<void> {
    await this.write(
      this.entries().map(entry =>
        entry.connection.serverName === serverName ? { ...entry, enabled } : entry),
      undefined,
    )
  }

  /** Release the scope subscription. */
  dispose(): void {
    this.offScope()
    this.listeners.clear()
  }

  /**
   * The list as the user wrote it. The user layer is read rather than the
   * resolved section so a write never turns the Host's defaults into stored
   * overrides.
   */
  private entries(): McpServerEntry[] {
    const user = this.sources.scope.getSnapshot().user as McpServersSettings | undefined
    return [...user?.servers ?? []]
  }

  private async write(next: McpServerEntry[], added: string | undefined): Promise<void> {
    if (this.saving) return
    this.saving = true
    this.rejected = undefined
    this.publish()
    try {
      await this.sources.scope.set('servers', next)
    } finally {
      this.saving = false
      // The Host validates each entry and the list; what it kept is what stands.
      const kept = this.entries().some(entry => entry.connection.serverName === added)
      this.rejected = added !== undefined && !kept ? added : undefined
      this.publish()
    }
  }

  private build(): McpServersState {
    const scope = this.sources.scope.getSnapshot()
    const enabledByServer: Record<string, boolean> = {}
    for (const entry of scope.value?.servers ?? []) {
      enabledByServer[entry.connection.serverName] = entry.enabled !== false
    }
    return {
      available: scope.status === 'ready',
      writable: scope.writable,
      status: this.status,
      saving: this.saving,
      rejected: this.rejected,
      enabledByServer,
    }
  }

  private publish(): void {
    this.snapshot = this.build()
    for (const listener of [...this.listeners]) listener()
  }
}

/**
 * Parse `KEY=VALUE` or `Name: value` lines into a record.
 * @param text - one pair per line; blank lines are skipped.
 * @param separator - `=` for environment variables, `:` for headers.
 * @returns the record, or the first line that is not a pair.
 */
export function parsePairs(
  text: string,
  separator: '=' | ':',
): { ok: true; value: Record<string, string> } | { ok: false; line: string } {
  const value: Record<string, string> = {}
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line === '') continue
    const at = line.indexOf(separator)
    if (at <= 0) return { ok: false, line }
    value[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return { ok: true, value }
}
