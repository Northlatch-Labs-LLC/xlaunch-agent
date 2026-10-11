/** The section controller: the status read, the list writes, and the toggle. */

import { describe, expect, it, vi } from 'vitest'
import type { SettingsScope, SettingsScopeSnapshot } from '@xlaunch/client-ui-settings/client'
import {
  MCP_SERVERS_NS, McpServersSettingsController, parsePairs,
} from '../src/client/mcp-servers-controller.ts'
import type { McpServerConnection, McpServersSettings, McpStatusState } from '../src/client/mcp-servers-controller.ts'

/** A stdio connection as the add form builds it. */
function stdio(serverName = 'a'): McpServerConnection {
  return { transport: 'stdio', serverName, command: 'run' }
}

interface ScopeOptions {
  user?: McpServersSettings
  value?: McpServersSettings
  status?: SettingsScopeSnapshot<McpServersSettings>['status']
  writable?: boolean
  /** Whether writes are kept: the fake scope updates its user layer when true. */
  keepsWrites?: boolean
}

/**
 * A settings scope fake whose writes land on the user layer (or do not, for
 * the host-refused paths).
 */
function fakeScope(options: ScopeOptions = {}): {
  scope: SettingsScope<McpServersSettings>
  writes: Array<{ field: string; value: unknown }>
  publish: () => void
} {
  const snapshot: SettingsScopeSnapshot<McpServersSettings> = {
    status: options.status ?? 'ready',
    value: options.value,
    base: undefined,
    user: options.user,
    revision: 1,
    writable: options.writable ?? true,
    mode: 'host',
  }
  const current = snapshot
  const listeners = new Set<() => void>()
  const writes: Array<{ field: string; value: unknown }> = []
  const scope: SettingsScope<McpServersSettings> = {
    getSnapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    mutate: vi.fn(() => Promise.resolve()),
    set: (field, value) => {
      writes.push({ field, value })
      if (options.keepsWrites ?? true) {
        current.user = { servers: value as McpServerConnection[] }
        for (const listener of [...listeners]) listener()
      }
      return Promise.resolve()
    },
    unset: vi.fn(() => Promise.resolve()),
  }
  return { scope, writes, publish: () => { for (const listener of [...listeners]) listener() } }
}

/** A controller over a fake scope whose status read answers from a mutable cell. */
function controllerOver(
  scope: SettingsScope<McpServersSettings>,
  status: { value: McpStatusState | Promise<McpStatusState> },
): McpServersSettingsController {
  return new McpServersSettingsController({
    scope,
    readStatus: () => Promise.resolve(status.value).then((resolved) => {
      status.value = resolved
      return resolved
    }),
  })
}

describe('McpServersSettingsController', () => {
  it('reads the status once at construction and joins the enable states by server name', async () => {
    const readStatus = vi.fn(() => Promise.resolve({
      kind: 'ready' as const,
      servers: [{ serverName: 'a', transport: 'stdio' as const, target: 'run', status: { phase: 'connected' as const, toolCount: 2 } }],
    }))
    const { scope } = fakeScope({
      value: {
        servers: [
          { enabled: true, connection: stdio() },
          { enabled: false, connection: { transport: 'streamable-http', serverName: 'b', url: 'http://x/mcp' } },
        ],
      },
      user: { servers: [{ enabled: true, connection: stdio() }] },
    })
    const controller = new McpServersSettingsController({ scope, readStatus })
    await vi.waitFor(() => { expect(readStatus).toHaveBeenCalledTimes(1) })
    const state = controller.state.getSnapshot()
    expect(state.available).toBe(true)
    expect(state.writable).toBe(true)
    expect(state.status).toEqual({
      kind: 'ready',
      servers: [{ serverName: 'a', transport: 'stdio', target: 'run', status: { phase: 'connected', toolCount: 2 } }],
    })
    // The resolved section is what a toggle reflects: an entry the document
    // stores disabled reads as off even before anything is written.
    expect(state.enabledByServer).toEqual({ a: true, b: false })
    controller.dispose()
  })

  it('publishes state changes to its subscribers and stops after unsubscribe', async () => {
    const cell: { value: McpStatusState } = { value: { kind: 'loading' } }
    const { scope } = fakeScope()
    const controller = new McpServersSettingsController({
      scope,
      readStatus: () => Promise.resolve(cell.value),
    })
    const listener = vi.fn()
    const unsubscribe = controller.state.subscribe(listener)
    await controller.reload()
    expect(listener).toHaveBeenCalled()
    unsubscribe()
    listener.mockClear()
    await controller.reload()
    expect(listener).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('reports a failed read as its own state, never as an empty list', async () => {
    const { scope } = fakeScope()
    const controller = controllerOver(scope, { value: Promise.reject(new Error('host gone')) })
    await vi.waitFor(() => {
      expect(controller.state.getSnapshot().status).toEqual({ kind: 'failed', message: 'Error: host gone' })
    })
    controller.dispose()
  })

  it('drops a superseded read', async () => {
    let releaseFirst: (state: McpStatusState) => void = () => {}
    const first = new Promise<McpStatusState>((resolve) => { releaseFirst = resolve })
    let calls = 0
    const controller = new McpServersSettingsController({
      scope: fakeScope().scope,
      readStatus: () => {
        calls += 1
        return calls === 1 ? first : Promise.resolve({ kind: 'ready', servers: [] })
      },
    })
    await controller.reload()
    expect(controller.state.getSnapshot().status).toEqual({ kind: 'ready', servers: [] })
    releaseFirst({ kind: 'ready', servers: [{ serverName: 'stale', transport: 'stdio', target: 'x', status: { phase: 'connected', toolCount: 0 } }] })
    await Promise.resolve()
    expect(controller.state.getSnapshot().status).toEqual({ kind: 'ready', servers: [] })
    controller.dispose()
  })

  it('adds an enabled entry by writing the whole user list', async () => {
    const existing: McpServersSettings = { servers: [{ enabled: true, connection: stdio() }] }
    const { scope, writes } = fakeScope({ user: existing, value: existing })
    const controller = controllerOver(scope, { value: { kind: 'ready', servers: [] } })
    await controller.add({ transport: 'streamable-http', serverName: 'b', url: 'http://x/mcp' })
    expect(writes).toEqual([{
      field: 'servers',
      value: [
        { enabled: true, connection: stdio() },
        { enabled: true, connection: { transport: 'streamable-http', serverName: 'b', url: 'http://x/mcp' } },
      ],
    }])
    expect(controller.state.getSnapshot().rejected).toBeUndefined()
    controller.dispose()
  })

  it('reports a server the host refused to keep', async () => {
    const { scope, writes } = fakeScope({ user: { servers: [] }, keepsWrites: false })
    const controller = controllerOver(scope, { value: { kind: 'ready', servers: [] } })
    await controller.add(stdio('dup'))
    expect(writes).toHaveLength(1)
    expect(controller.state.getSnapshot().rejected).toBe('dup')
    controller.dispose()
  })

  it('removes one server by name and leaves the rest', async () => {
    const existing: McpServersSettings = {
      servers: [{ enabled: true, connection: stdio('a') }, { enabled: false, connection: stdio('b') }],
    }
    const { scope, writes } = fakeScope({ user: existing, value: existing })
    const controller = controllerOver(scope, { value: { kind: 'ready', servers: [] } })
    await controller.remove('a')
    expect(writes).toEqual([{ field: 'servers', value: [{ enabled: false, connection: stdio('b') }] }])
    controller.dispose()
  })

  it('toggles one entry without disturbing the others', async () => {
    const existing: McpServersSettings = {
      servers: [
        { enabled: true, connection: stdio('a') },
        { connection: { transport: 'streamable-http', serverName: 'b', url: 'http://x/mcp' } },
      ],
    }
    const { scope, writes } = fakeScope({ user: existing, value: existing })
    const controller = controllerOver(scope, { value: { kind: 'ready', servers: [] } })
    await controller.setEnabled('a', false)
    expect(writes).toEqual([{
      field: 'servers',
      value: [
        { enabled: false, connection: stdio('a') },
        { connection: { transport: 'streamable-http', serverName: 'b', url: 'http://x/mcp' } },
      ],
    }])
    await controller.setEnabled('a', true)
    const secondWrite = writes[1]!.value as NonNullable<McpServersSettings['servers']>
    expect(secondWrite[0]).toEqual({ enabled: true, connection: stdio('a') })
    controller.dispose()
  })

  it('serializes writes and drops the ones queued while one is in flight', async () => {
    let release: () => void = () => {}
    const { scope, writes } = fakeScope({ user: { servers: [] }, keepsWrites: false })
    const controller = controllerOver(scope, { value: { kind: 'ready', servers: [] } })
    const gate = new Promise<void>((resolve) => { release = resolve })
    // The write the gate holds never persists, so the host "kept" nothing.
    scope.set = (field, value) => {
      writes.push({ field, value })
      return gate
    }
    const first = controller.add(stdio('first'))
    const second = controller.add(stdio('second'))
    await Promise.resolve()
    release()
    await first
    await second
    expect(writes).toHaveLength(1)
    expect(controller.state.getSnapshot().rejected).toBe('first')
    await controller.add(stdio('third'))
    expect(writes).toHaveLength(2)
    controller.dispose()
  })

  it('reflects an unavailable section', () => {
    const { scope } = fakeScope({ status: 'unavailable', writable: false })
    const controller = controllerOver(scope, { value: { kind: 'loading' } })
    const state = controller.state.getSnapshot()
    expect(state.available).toBe(false)
    expect(state.writable).toBe(false)
    expect(state.enabledByServer).toEqual({})
    controller.dispose()
  })

  it('re-reads the status on demand', async () => {
    const cell: { value: McpStatusState } = { value: { kind: 'loading' } }
    const { scope } = fakeScope()
    const readStatus = vi.fn(() => Promise.resolve(cell.value))
    const controller = new McpServersSettingsController({ scope, readStatus })
    await vi.waitFor(() => { expect(readStatus).toHaveBeenCalledTimes(1) })
    cell.value = { kind: 'ready', servers: [] }
    await controller.reload()
    expect(readStatus).toHaveBeenCalledTimes(2)
    controller.dispose()
  })
})

describe('parsePairs', () => {
  it('parses one pair per line, skipping blank lines', () => {
    expect(parsePairs('A=1\n\nB = 2', '=')).toEqual({ ok: true, value: { A: '1', B: '2' } })
    expect(parsePairs('X-Bearer: token', ':')).toEqual({ ok: true, value: { 'X-Bearer': 'token' } })
  })

  it('names the first line that is not a pair', () => {
    expect(parsePairs('A=1\nbroken', '=')).toEqual({ ok: false, line: 'broken' })
    expect(parsePairs(':noseparator', ':')).toEqual({ ok: false, line: ':noseparator' })
  })
})

describe('the namespace the page edits', () => {
  it('is the manager\'s settings section', () => {
    expect(MCP_SERVERS_NS).toBe('mcp-servers')
  })
})
