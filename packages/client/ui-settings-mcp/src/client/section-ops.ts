/**
 * The section's write grammar: one path op per user action, each naming a
 * single element of the stored list. The redacted views a browser scope reads
 * withhold every entry's env and header values, so an op must never restate an
 * element it was not given — appending one element, splicing one out, and
 * flipping one entry's `enabled` field are the three shapes, and the siblings'
 * stored credentials survive by construction. Pure data with no runtime
 * imports: the Host-side tests apply these ops through the real settings
 * engine against real redacted views, so the ops a browser sends and the ops
 * judged against the stored document are the same code.
 *
 * @module @xlaunch/client-ui-settings-mcp/section-ops
 */

import type { JsonValue } from '@xlaunch/util-values'

/**
 * One server connection as the settings document stores it; the Host fills
 * every omitted default.
 */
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

/** One path-addressed mutation, the settings wire's own op shape. */
export type SectionOp =
  | { op: 'set'; path: string[]; value: JsonValue }
  | { op: 'unset'; path: string[] }

/** The stored list's segment of every op path. */
const SERVERS = 'servers'

/**
 * The stored-list position of one server. The resolved section preserves the
 * stored order and length, and a redacted resolved entry keeps its name, so
 * the resolved list indexes the stored one.
 * @param resolvedServers - the resolved section's entries, redacted or not.
 * @param serverName - the server's namespace.
 * @returns the entry's position, or `undefined` when the section lacks it.
 */
export function serverIndex(
  resolvedServers: ReadonlyArray<{ connection: { serverName: string } }>,
  serverName: string,
): number | undefined {
  const index = resolvedServers.findIndex(entry => entry.connection.serverName === serverName)
  return index === -1 ? undefined : index
}

/**
 * The op that adds one server: append one wrapped entry at the end of the
 * stored list.
 * @param storedLength - the stored list's length, the append position.
 * @param entry - the connection as the form built it.
 * @returns the append op.
 */
export function appendServerOp(storedLength: number, entry: McpServerConnection): SectionOp {
  return {
    op: 'set',
    path: [SERVERS, String(storedLength)],
    value: { enabled: true, connection: entry },
  }
}

/**
 * The op that removes one server: splice its element out, shifting the later
 * entries down one.
 * @param index - the entry's position in the stored list.
 * @returns the splice op.
 */
export function removeServerOp(index: number): SectionOp {
  return { op: 'unset', path: [SERVERS, String(index)] }
}

/**
 * The op that toggles one server: set that entry's `enabled` field and restate
 * nothing else about the element.
 * @param index - the entry's position in the stored list.
 * @param enabled - whether the server mounts.
 * @returns the per-field op.
 */
export function toggleServerOp(index: number, enabled: boolean): SectionOp {
  return { op: 'set', path: [SERVERS, String(index), 'enabled'], value: enabled }
}
