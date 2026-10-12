/**
 * The section's write grammar judged against a REAL redacted wire view: a real
 * settings provider stores the document, `describe({ redactSecrets: true })`
 * produces the view exactly as the Host wire serves it (JSON round-trip
 * included), and the per-element mutations the browser page sends are applied
 * through the real engine the way the wire would apply them. What must never
 * regress: a list write born from a redacted view cannot destroy the
 * credential values that view withheld, and the view keeps withholding them.
 *
 * The op literals repeat the page's write grammar
 * (`client-ui-settings-mcp`'s section-ops) because a Host spec cannot import
 * client source; the client package's controller spec pins that the controller
 * sends exactly these shapes. Lives beside the manager because the redacted
 * view and the stored document are Host facts.
 *
 * @module
 */

import { Context } from '@xlaunch/cordis'
import { MemorySettings } from '../../../settings/settings/tests/memory.ts'
import { SettingsConflictError } from '@xlaunch/settings'
// The client-safe wire vocabulary, not `@xlaunch/api-remotes/client`: that
// client face assembles every generated Remote and cannot enter the Host
// build graph (see ui-settings' settings-scope note).
import type { SettingsNamespaceView, SettingsPathOpView } from '@xlaunch/settings/types'
import type { JsonValue } from '@xlaunch/util-values'
import {
  assertServiceableMcpServers, MCP_SERVERS_SETTINGS_NAMESPACE, McpServersSettingsSchema,
} from '../src/index.ts'
import { describe, expect, it } from 'vitest'

/** A stdio connection with one credential, as the add form builds it. */
function stdio(serverName: string, env?: Record<string, string>): Record<string, unknown> {
  return { transport: 'stdio', serverName, command: `run-${serverName}`, ...(env === undefined ? {} : { env }) }
}

/** The stored list's segment of every op path. */
const SERVERS = 'servers'

/** The page's toggle op: set one entry's `enabled` field, restating nothing else. */
function toggleOp(index: number, enabled: boolean): SettingsPathOpView {
  return { op: 'set', path: [SERVERS, String(index), 'enabled'], value: enabled }
}

/** The page's removal op: splice one element out; later entries shift down one. */
function removeOp(index: number): SettingsPathOpView {
  return { op: 'unset', path: [SERVERS, String(index)] }
}

/** The page's add op: append one wrapped entry at the end of the stored list. */
function appendOp(storedLength: number, entry: Record<string, unknown>): SettingsPathOpView {
  return { op: 'set', path: [SERVERS, String(storedLength)], value: { enabled: true, connection: entry } as JsonValue }
}

/** The resolved section's entries, as the page sees them. */
function resolvedServers(view: SettingsNamespaceView): Array<{ connection: { serverName: string } }> {
  return (view.value as { servers: Array<{ connection: { serverName: string } }> }).servers
}

interface Seeded {
  /** The section's redacted wire view as it stands right now. */
  view: () => SettingsNamespaceView
  /** The stored raw section (a detached copy of provider storage). */
  stored: () => { servers?: unknown[] }
  /**
   * The write the page would issue: the ops applied through the real engine
   * behind the latest view's revision fence, answered like the wire — the
   * remote maps a stale fence to `conflict` and a provider refusal to `refused`.
   */
  write: (ops: SettingsPathOpView[]) => Promise<'committed' | 'conflict' | 'refused'>
}

/** The section descriptor as the Host wire serves it: always redacted, always JSON. */
function wireView(settings: MemorySettings): SettingsNamespaceView {
  const descriptor = settings.describe({ redactSecrets: true })
    .find(candidate => candidate.ns === MCP_SERVERS_SETTINGS_NAMESPACE)
  if (descriptor === undefined) throw new Error('the mcp-servers descriptor is missing')
  return JSON.parse(JSON.stringify({
    ns: descriptor.ns,
    schema: descriptor.schema,
    value: descriptor.value,
    ...(descriptor.base === undefined ? {} : { base: descriptor.base }),
    ...(descriptor.user === undefined ? {} : { user: descriptor.user }),
    applies: descriptor.applies,
    secrets: descriptor.secrets,
    revision: descriptor.revision,
  })) as SettingsNamespaceView
}

/** Mount a real provider over `doc` and register the section exactly as the manager does. */
async function seeded(doc: Record<string, unknown>): Promise<Seeded> {
  const ctx = new Context()
  await ctx.plugin(MemorySettings, { doc })
  const settings = ctx.settings as MemorySettings
  settings.register(MCP_SERVERS_SETTINGS_NAMESPACE, McpServersSettingsSchema, {
    validate: assertServiceableMcpServers,
  })
  return {
    view: () => wireView(settings),
    stored: () => structuredClone(settings.doc[MCP_SERVERS_SETTINGS_NAMESPACE]) as { servers?: unknown[] },
    write: async (ops) => {
      try {
        await settings.mutate(MCP_SERVERS_SETTINGS_NAMESPACE, ops, wireView(settings).revision)
      } catch (error: unknown) {
        return error instanceof SettingsConflictError ? 'conflict' : 'refused'
      }
      return 'committed'
    },
  }
}

/** A two-entry document holding one credential of each transport. */
function seededDoc(): Record<string, unknown> {
  return {
    [MCP_SERVERS_SETTINGS_NAMESPACE]: {
      servers: [
        { enabled: true, connection: stdio('a', { GH_TOKEN: 'sekrit' }) },
        { enabled: false, connection: { transport: 'streamable-http', serverName: 'b', url: 'http://localhost:3000/mcp', headers: { Authorization: 'Bearer tok' } } },
      ],
    },
  }
}

/** The stored entry of one server, or undefined when absent. */
function storedEntry(section: { servers?: unknown[] }, serverName: string): Record<string, unknown> | undefined {
  return (section.servers ?? []).find(entry =>
    (entry as { connection?: { serverName?: string } } | null)?.connection?.serverName === serverName) as
      | Record<string, unknown>
      | undefined
}

describe('section writes over a real redacted wire view', () => {
  it('keeps stored env values when a toggle is committed', async () => {
    const { stored, view, write } = await seeded(seededDoc())
    // The page derives its index from the redacted view: names survive, values do not.
    const index = resolvedServers(view()).findIndex(entry => entry.connection.serverName === 'a')
    expect(index).toBe(0)
    expect(await write([toggleOp(index, false)])).toBe('committed')
    expect(storedEntry(stored(), 'a')).toMatchObject({
      enabled: false,
      connection: { serverName: 'a', command: 'run-a', env: { GH_TOKEN: 'sekrit' } },
    })
    // The untouched entry keeps its credentials too.
    expect(storedEntry(stored(), 'b')).toMatchObject({ connection: { headers: { Authorization: 'Bearer tok' } } })
    // The write was born from a view that never carried the values.
    expect(JSON.stringify(view())).not.toContain('sekrit')
  })

  it('keeps stored header values when a removal shifts the list', async () => {
    const { stored, view, write } = await seeded(seededDoc())
    const index = resolvedServers(view()).findIndex(entry => entry.connection.serverName === 'a')
    expect(await write([removeOp(index)])).toBe('committed')
    const servers = stored().servers ?? []
    expect(servers).toHaveLength(1)
    // The survivor moved from index 1 to 0; its credential moved with it.
    expect(servers[0]).toMatchObject({
      enabled: false,
      connection: { serverName: 'b', headers: { Authorization: 'Bearer tok' } },
    })
    expect(JSON.stringify(view())).not.toContain('Bearer tok')
  })

  it('keeps stored values when an add appends its own entry', async () => {
    const { stored, view, write } = await seeded(seededDoc())
    const storedLength = ((view().user as { servers?: unknown[] }).servers ?? []).length
    expect(await write([appendOp(storedLength, stdio('c', { DISCORD_TOKEN: 'fresh' }))])).toBe('committed')
    const servers = stored().servers ?? []
    expect(servers).toHaveLength(3)
    expect(servers[0]).toMatchObject({ connection: { env: { GH_TOKEN: 'sekrit' } } })
    expect(servers[1]).toMatchObject({ connection: { headers: { Authorization: 'Bearer tok' } } })
    expect(servers[2]).toMatchObject({ enabled: true, connection: { serverName: 'c', env: { DISCORD_TOKEN: 'fresh' } } })
    expect(JSON.stringify(view())).not.toContain('sekrit')
  })

  it('surfaces a duplicate-name add as a refusal and keeps the list', async () => {
    const { stored, write } = await seeded(seededDoc())
    expect(await write([appendOp(2, stdio('a', { GH_TOKEN: 'again' }))])).toBe('refused')
    // The refused write never reached storage: the original value stands.
    expect(storedEntry(stored(), 'a')).toMatchObject({ connection: { env: { GH_TOKEN: 'sekrit' } } })
  })

  it('still withholds credential values and enumerates their positions after writes', async () => {
    const { view, write } = await seeded(seededDoc())
    expect(await write([appendOp(2, stdio('c', { DISCORD_TOKEN: 'fresh' }))])).toBe('committed')
    const redacted = view()
    expect(JSON.stringify(redacted)).not.toContain('sekrit')
    expect(JSON.stringify(redacted)).not.toContain('Bearer tok')
    expect(JSON.stringify(redacted)).not.toContain('fresh')
    expect(redacted.secrets).toEqual([
      { path: ['servers', '0', 'connection', 'env', 'GH_TOKEN'], set: true },
      { path: ['servers', '1', 'connection', 'headers', 'Authorization'], set: true },
      { path: ['servers', '2', 'connection', 'env', 'DISCORD_TOKEN'], set: true },
    ])
  })

  it('toggles and removes an entry of a legacy document, upgrading it in place', async () => {
    // 0.2.0-beta.3 stored bare connections. The engine normalizes the stored
    // section through the schema at registration, so the wire view carries the
    // wrapped entry with its env value withheld — and a per-index toggle
    // stores the wrapped shape without touching the value.
    const legacy: Record<string, unknown> = {
      [MCP_SERVERS_SETTINGS_NAMESPACE]: {
        servers: [{ transport: 'stdio', serverName: 'a', command: 'run-a', env: { GH_TOKEN: 'sekrit' } }],
      },
    }
    const { stored, view, write } = await seeded(legacy)
    expect(view().user).toMatchObject({ servers: [{ enabled: true, connection: { serverName: 'a', env: {} } }] })
    const index = resolvedServers(view()).findIndex(entry => entry.connection.serverName === 'a')
    expect(await write([toggleOp(index, false)])).toBe('committed')
    expect(storedEntry(stored(), 'a')).toMatchObject({ enabled: false, connection: { env: { GH_TOKEN: 'sekrit' } } })
    expect(await write([removeOp(0)])).toBe('committed')
    expect(stored().servers).toEqual([])
    expect(JSON.stringify(view())).not.toContain('sekrit')
  })

  it('boot probe: an undeclared secret key is withheld from the redacted view while stored secrets survive writes', async () => {
    // The verified-high blind spot, probed through the real engine at boot:
    // entry `a` is OUT of grammar — an stdio connection carrying `headers`,
    // which the stdio branch of the connection schema does not declare — and
    // its `headers.Authorization` is a secret-bearing key no schema position
    // declares. Entry `b` is in grammar: its `headers.Authorization` IS a
    // declared `role('secret')` position. The boot redacted view must
    // withhold BOTH (fail closed), keep the declared metadata visible, and
    // neither may cost the stored values on any write path.
    const doc: Record<string, unknown> = {
      [MCP_SERVERS_SETTINGS_NAMESPACE]: {
        servers: [
          {
            enabled: true,
            connection: {
              transport: 'stdio',
              serverName: 'a',
              command: 'run-a',
              env: { GH_TOKEN: 'sekrit' },
              // Out of grammar: `headers` exists only on the streamable-http branch.
              headers: { Authorization: 'Bearer rogue' },
            },
          },
          { enabled: false, connection: { transport: 'streamable-http', serverName: 'b', url: 'http://localhost:3000/mcp', headers: { Authorization: 'Bearer tok' } } },
        ],
      },
    }
    const { stored, view, write } = await seeded(doc)

    // The boot view, before any write: produced by the real describe() with
    // the wire's JSON round-trip.
    const booted = view()
    const connectionsOf = (layer: unknown) =>
      ((layer as { servers?: Array<{ connection: Record<string, unknown> }> }).servers ?? []).map(entry => entry.connection)

    // 1. Withheld out of grammar: the undeclared `headers` key is absent from
    //    every redacted layer of the stdio entry — not merely emptied. (On
    //    the http entry `headers` IS declared and shows as an empty dict.)
    for (const layer of [booted.value, booted.user, booted.base]) {
      if (layer === undefined) continue
      for (const connection of connectionsOf(layer)) {
        if (connection.transport !== 'stdio') continue
        expect(Object.hasOwn(connection, 'headers'), JSON.stringify(connection)).toBe(false)
      }
    }
    expect(Object.hasOwn(connectionsOf(booted.value)[0]!, 'headers')).toBe(false)
    expect(connectionsOf(booted.value)[1]!.headers).toEqual({})
    // Fail closed is not blank: declared stdio metadata stays visible.
    expect(connectionsOf(booted.value)[0]).toMatchObject({ transport: 'stdio', serverName: 'a', command: 'run-a' })

    // 2. Withheld in grammar: the declared secrets never reach the view either.
    expect(JSON.stringify(booted)).not.toContain('sekrit')
    expect(JSON.stringify(booted)).not.toContain('Bearer tok')
    expect(JSON.stringify(booted)).not.toContain('Bearer rogue')
    // The sidecar enumerates exactly the DECLARED positions — the stdio
    // branch's env slot and the http branch's headers slot — and nothing for
    // the undeclared key, which is not a slot the grammar knows.
    expect(booted.secrets).toEqual([
      { path: ['servers', '0', 'connection', 'env', 'GH_TOKEN'], set: true },
      { path: ['servers', '1', 'connection', 'headers', 'Authorization'], set: true },
    ])

    // 3. Preserved: a real write born from this view (the page's toggle) must
    //    leave every stored value — declared AND out-of-grammar — in place,
    //    and the post-write view must withhold all of them again.
    const index = resolvedServers(booted).findIndex(entry => entry.connection.serverName === 'a')
    expect(await write([toggleOp(index, false)])).toBe('committed')
    const kept = storedEntry(stored(), 'a')
    expect(kept).toMatchObject({
      enabled: false,
      connection: {
        env: { GH_TOKEN: 'sekrit' },
        headers: { Authorization: 'Bearer rogue' },
      },
    })
    expect(storedEntry(stored(), 'b')).toMatchObject({ connection: { headers: { Authorization: 'Bearer tok' } } })
    const after = view()
    expect(JSON.stringify(after)).not.toContain('sekrit')
    expect(JSON.stringify(after)).not.toContain('Bearer tok')
    expect(JSON.stringify(after)).not.toContain('Bearer rogue')
    expect(Object.hasOwn(connectionsOf(after.value)[0]!, 'headers')).toBe(false)
  })
})
