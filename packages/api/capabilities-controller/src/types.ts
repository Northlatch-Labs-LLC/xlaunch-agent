/**
 * Wire vocabulary of the capability management Remotes, and the Cordis event
 * declarations a Client compilation face needs. Client-safe: nothing here
 * reaches a Host-only symbol.
 *
 * @module @xlaunch/api-capabilities-controller/types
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
   * could not be started at all.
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

/** One user-defined slash command and whether the registry holds it. */
export interface UserCommandValue {
  /** Lowercase name without the leading slash. */
  readonly name: string
  readonly description: string
  /** The prompt template; `$ARGUMENTS` marks where typed input goes. */
  readonly prompt: string
  /** False when the registry refused the command; `error` says why. */
  readonly registered: boolean
  readonly error?: string
}

/** Every configured user command, in its listed order. */
export interface UserCommandsStatusValue {
  readonly commands: readonly UserCommandValue[]
}

/** One command inside a hook group. */
export interface HookCommandValue {
  readonly command: string
  /** False for a hook type the bridge does not run; only `command` hooks run. */
  readonly runs: boolean
  readonly timeoutSec?: number
}

/** One matcher group of one event, addressed by its position. */
export interface HookGroupValue {
  readonly event: string
  /** Position of this group inside its event's list. */
  readonly index: number
  readonly matcher?: string
  readonly hooks: readonly HookCommandValue[]
}

/** The hook configuration and the state of the bridge that runs it. */
export interface HooksStatusValue {
  /** Events that can carry hooks, in lifecycle order. */
  readonly events: readonly string[]
  /** Events with no matcher subject; a matcher on one is discarded. */
  readonly matcherlessEvents: readonly string[]
  readonly groups: readonly HookGroupValue[]
  /** `idle` with no hooks configured; `failed` carries why no hook can fire. */
  readonly bridge:
    | { readonly state: 'idle' }
    | { readonly state: 'running' }
    | { readonly state: 'failed'; readonly error: string }
}

/** One instruction file the agent loads, existing or not. */
export interface MemoryFileValue {
  /** Absolute path; the address a read or write names. */
  readonly path: string
  /** The path as the agent is told it. */
  readonly displayPath: string
  /** `user` applies to every project; `project` to the chosen one. */
  readonly scope: 'user' | 'project'
  readonly exists: boolean
  /** File size in bytes; absent when the file does not exist. */
  readonly bytes?: number
}

/** Request for the instruction files of one project. */
export interface MemoryFilesRequest {
  /** The project's workspace; omitted lists the user-global file alone. */
  readonly workspaceId?: string
}

/** The instruction files, in the agent's precedence order. */
export interface MemoryFilesValue {
  readonly files: readonly MemoryFileValue[]
  /** Most bytes one file may hold; the agent ignores a larger one. */
  readonly maxBytes: number
}

/** Request to read one instruction file. */
export interface MemoryReadRequest {
  readonly workspaceId?: string
  readonly path: string
}

/** One instruction file's text. */
export interface MemoryReadValue {
  readonly path: string
  readonly content: string
}

/** Request to write one instruction file. */
export interface MemoryWriteRequest {
  readonly workspaceId?: string
  readonly path: string
  readonly content: string
}

/** Where Computer Use stands on the machine the harness runs on. */
export interface ComputerUseStatusValue {
  /** The operating system, as Node names it. */
  readonly platform: string
  /** Whether this operating system has a driver. */
  readonly supported: boolean
  readonly enabled: boolean
  readonly confirmActions: boolean
  /** Whether the `computer` tool is registered right now. */
  readonly toolRegistered: boolean
  /**
   * The operating system's consent answers. Absent on an unsupported
   * platform; `ok: false` when the system could not be asked, which is never
   * to be read as a refusal or a grant.
   */
  readonly consent?:
    | { readonly ok: true; readonly screenRecording: boolean; readonly accessibility: boolean }
    | { readonly ok: false; readonly error: string }
}

/** The subagent providers this deployment registered. */
export interface SubagentProvidersValue {
  readonly providers: readonly string[]
}

declare module '@xlaunch/cordis' {
  interface Events {
    /**
     * The set of managed MCP servers, or the state of one of them, changed.
     * An unfiltered invalidation: consumers read the status again.
     * @mode emit
     */
    'mcp-servers/change'(): void
    /**
     * The set of user commands, or whether the registry holds one, changed.
     * @mode emit
     */
    'user-commands/change'(): void
    /**
     * The hook configuration or the state of the hook bridge changed.
     * @mode emit
     */
    'hooks/change'(): void
  }
}
