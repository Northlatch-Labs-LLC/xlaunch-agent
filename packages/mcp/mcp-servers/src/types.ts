/**
 * Wire vocabulary of the managed MCP servers surface, and the Cordis event
 * declarations a Client compilation face needs. Client-safe: nothing here
 * reaches a Host-only symbol.
 *
 * @module @xlaunch/mcp-servers/types
 */

// Type-only: brings the module this file augments into a program that would
// not otherwise load it (the Client face imports nothing else from cordis).
import type {} from '@xlaunch/cordis'

/** Where one configured MCP server's connection stands. */
export type McpServerStatusValue =
  | { readonly phase: 'connecting'; readonly attempt: number }
  | { readonly phase: 'connected'; readonly toolCount: number }
  | {
    readonly phase: 'retrying'
    readonly attempt: number
    readonly maxAttempts: number
    readonly delayMs: number
    readonly error?: string
  }
  /**
   * Nothing is trying to connect. `reason` is `reconnect-disabled`,
   * `attempts-exhausted`, `close-timeout`, or `mount-failed` when the server
   * could not be started at all; `disabled` when its settings entry is
   * disabled and the manager therefore mounts nothing for it.
   */
  | { readonly phase: 'stopped'; readonly reason: string; readonly error?: string }

/** One configured MCP server and its live state. */
export interface McpServerValue {
  /** The server's namespace; its tools are `mcp__<serverName>__<tool>`. */
  readonly serverName: string
  readonly transport: 'stdio' | 'streamable-http'
  /** The command line for stdio, the URL for Streamable HTTP. Never carries env or header values. */
  readonly target: string
  readonly status: McpServerStatusValue
}

/** Every MCP server the settings document configures, in its listed order. */
export interface McpServersStatusValue {
  readonly servers: readonly McpServerValue[]
}

declare module '@xlaunch/cordis' {
  interface Events {
    /**
     * The set of managed MCP servers, or the state of one of them, changed.
     * An unfiltered invalidation: consumers read the status again.
     * @mode emit
     */
    'mcp-servers/change'(): void
  }
}
