/**
 * The managed MCP server surface: the settings section it installs, the mounts
 * it keeps in step with that section, and the status it reports.
 *
 * The real `@xlaunch/mcp-client` bridge is mocked at the module edge — its
 * schema stays actual, so the section's connection normalization is judged
 * against the plugin's own grammar — while `apply` records mounts and
 * disposals instead of connecting to any server.
 *
 * @module
 */

import { Context } from '@xlaunch/cordis'
import { MemorySettings } from '../../../settings/settings/tests/memory.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assertServiceableMcpServers,
  MCP_SERVERS_SETTINGS_NAMESPACE,
  McpServersController,
  McpServersSettingsSchema,
} from '../src/mcp-servers.ts'
import { apply as entryApply, inject as entryInject, name as entryName } from '../src/index.ts'

/** The mount log the mocked bridge records into; hoisted for the factory. */
const stub = vi.hoisted(() => ({
  log: [] as { serverName: string; config: Record<string, unknown> }[],
  disposals: [] as string[],
  /** Non-empty when the plugin unit itself must be unresolvable, so `ctx.plugin` throws synchronously. */
  failFor: new Set<string>(),
}))

vi.mock('@xlaunch/mcp-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xlaunch/mcp-client')>()
  const recordMount = async (ctx: Context, config: { serverName: string }): Promise<void> => {
    stub.log.push({ serverName: config.serverName, config })
    ctx.effect(() => () => { stub.disposals.push(config.serverName) }, 'stub: mount disposal')
  }
  return {
    ...actual,
    name: 'mcp-client-stub',
    inject: [],
    get apply() {
      if (stub.failFor.size > 0) throw new Error('stub plugin unit is unresolvable')
      return recordMount
    },
  }
})

/** A stdio settings entry as a user document would store it; the namespace defaults to `a`. */
function stdioEntry(command: string, enabled = true, serverName = 'a'): { enabled: boolean; connection: Record<string, unknown> } {
  return { enabled, connection: { transport: 'stdio', serverName, command } }
}

/** Resolve a settings document through the section schema, discarding the envelope typing. */
function resolve(doc: object): { servers: Array<{ enabled: boolean; connection: Record<string, unknown> }> } {
  return McpServersSettingsSchema(doc) as unknown as { servers: Array<{ enabled: boolean; connection: Record<string, unknown> }> }
}

/** One committed `mcp-servers/change` emission. */
function nextChange(ctx: Context): Promise<void> {
  return new Promise((resolve) => {
    const off = ctx.on('mcp-servers/change', () => {
      off()
      resolve()
    })
  })
}

/** Flush the fiber activations and watcher invocations the last write scheduled. */
async function settle(): Promise<void> {
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
}

interface Booted {
  ctx: Context
  settings: MemorySettings
  controller: McpServersController
}

/**
 * Mount a real in-memory settings provider and the manager over it.
 * @param doc - the settings document the provider "storage" starts with.
 * @returns the context, the provider, and the controller service.
 */
async function boot(doc: Record<string, unknown> = {}): Promise<Booted> {
  const ctx = new Context()
  ctx.provide('typert', {} as never)
  ctx.provide('tools', {} as never)
  await ctx.plugin(MemorySettings, { doc })
  const fiber = ctx.plugin(McpServersController)
  await fiber.await()
  await settle()
  return { ctx, settings: ctx.settings as MemorySettings, controller: ctx.mcpServersController }
}

beforeEach(() => {
  stub.log.length = 0
  stub.disposals.length = 0
  stub.failFor.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the mcp-servers settings schema', () => {
  it('defaults the section and every enable toggle', () => {
    expect(resolve({}).servers).toEqual([])
    const resolved = resolve({ servers: [{ connection: { transport: 'stdio', serverName: 'a', command: 'run' } }] })
    expect(resolved.servers).toHaveLength(1)
    expect(resolved.servers[0]!.enabled).toBe(true)
    // The connection is normalized by the mcp-client schema itself, not a fork of it.
    expect(resolved.servers[0]!.connection).toMatchObject({ serverName: 'a', command: 'run', args: [] })
  })

  it('keeps the two transports apart', () => {
    const resolved = resolve({
      servers: [{ connection: { transport: 'streamable-http', serverName: 'b', url: 'http://localhost:3000/mcp' } }],
    })
    expect(resolved.servers[0]!.connection)
      .toMatchObject({ transport: 'streamable-http', url: 'http://localhost:3000/mcp' })
    expect(() => resolve({
      servers: [{ connection: { transport: 'carrier-pigeon', serverName: 'c' } }],
    })).toThrow()
  })

  it('refuses a duplicated server name, disabled or not', () => {
    const entry = (name: string): { connection: Record<string, unknown> } => ({
      connection: { transport: 'stdio', serverName: name, command: 'run' },
    })
    expect(() => { assertServiceableMcpServers({ servers: [entry('a'), entry('b')] as never }) }).not.toThrow()
    expect(() => { assertServiceableMcpServers({ servers: [entry('a'), entry('a')] as never }) })
      .toThrow(/^mcp-servers\.servers lists "a" twice/)
    const disabled = (enabled: boolean): { enabled: boolean; connection: Record<string, unknown> } => ({
      enabled,
      connection: { transport: 'stdio', serverName: 'a', command: 'run' },
    })
    expect(() => { assertServiceableMcpServers({ servers: [disabled(false), disabled(false)] as never }) })
      .toThrow(/^mcp-servers\.servers lists "a" twice/)
  })
})

describe('section documents written before the entry wrapper', () => {
  /** The shape 0.2.0-beta.3 persisted: bare `@xlaunch/mcp-client` configurations. */
  const legacyDoc = {
    servers: [
      { transport: 'stdio', serverName: 'a', command: 'run-a', args: ['-y'], env: { TOKEN: 't' } },
      { transport: 'streamable-http', serverName: 'b', url: 'http://localhost:3000/mcp' },
    ],
  }

  it('normalizes every bare entry to an enabled wrapped entry', () => {
    const resolved = resolve(legacyDoc)
    expect(resolved.servers).toHaveLength(2)
    expect(resolved.servers[0]).toMatchObject({
      enabled: true,
      connection: { transport: 'stdio', serverName: 'a', command: 'run-a', args: ['-y'], env: { TOKEN: 't' } },
    })
    expect(resolved.servers[1]).toMatchObject({
      enabled: true,
      connection: { transport: 'streamable-http', serverName: 'b', url: 'http://localhost:3000/mcp' },
    })
  })

  it('keeps current entries wrapped and normalizes only the bare ones', () => {
    const resolved = resolve({
      servers: [{ enabled: false, connection: { transport: 'stdio', serverName: 'a', command: 'run-a' } }, legacyDoc.servers[0]!],
    })
    expect(resolved.servers[0]).toMatchObject({ enabled: false, connection: { serverName: 'a' } })
    expect(resolved.servers[1]).toMatchObject({ enabled: true, connection: { serverName: 'a', command: 'run-a' } })
  })

  it('refuses an entry that is neither wrapped nor a bare configuration', () => {
    expect(() => resolve({ servers: [{ enabled: true }] })).toThrow()
    expect(() => resolve({ servers: [{ transport: 'stdio', command: 'no-name' }] })).toThrow()
    expect(() => resolve({ servers: [null] })).toThrow()
  })

  it('mounts every server of a stored legacy document and lists it', async () => {
    const { controller } = await boot({ [MCP_SERVERS_SETTINGS_NAMESPACE]: legacyDoc })
    expect(stub.log.map(mount => mount.serverName)).toEqual(['a', 'b'])
    const { servers } = await controller.status()
    expect(servers).toHaveLength(2)
    expect(servers[0]).toMatchObject({ serverName: 'a', transport: 'stdio', target: 'run-a -y' })
    expect(servers[1]).toMatchObject({ serverName: 'b', transport: 'streamable-http', target: 'http://localhost:3000/mcp' })
  })

  it('keeps the legacy list writable: a committed write stores the wrapped shape', async () => {
    const { ctx, settings, controller } = await boot({ [MCP_SERVERS_SETTINGS_NAMESPACE]: legacyDoc })
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, {
      servers: [legacyDoc.servers[0]!, { enabled: false, connection: { transport: 'stdio', serverName: 'c', command: 'run-c' } }],
    })
    await changed
    await settle()
    // The unchanged legacy entry keeps its mount, the removed one is disposed,
    // and the disabled one stays unmounted.
    expect(stub.log.map(mount => mount.serverName)).toEqual(['a', 'b'])
    expect(stub.disposals).toEqual(['b'])
    // The Host saw the wrapped shape the write stored, not a re-normalized bare one.
    expect(settings.get(MCP_SERVERS_SETTINGS_NAMESPACE)).toMatchObject({
      servers: [{ connection: { serverName: 'a' } }, { enabled: false, connection: { serverName: 'c' } }],
    })
    const { servers } = await controller.status()
    expect(servers[0]).toMatchObject({ serverName: 'a', status: { phase: 'connecting' } })
    expect(servers[1]).toMatchObject({ serverName: 'c', status: { phase: 'stopped', reason: 'disabled' } })
  })
})

describe('mounts kept in step with the settings section', () => {
  it('mounts nothing for an empty section', async () => {
    const { controller } = await boot()
    expect(stub.log).toEqual([])
    expect(await controller.status()).toEqual({ servers: [] })
  })

  it('mounts one bridge per enabled entry at installation', async () => {
    const { controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    expect(stub.log).toHaveLength(1)
    expect(stub.log[0]!.serverName).toBe('a')
    const { servers } = await controller.status()
    expect(servers).toHaveLength(1)
    expect(servers[0]).toMatchObject({
      serverName: 'a',
      transport: 'stdio',
      target: 'run-a',
      status: { phase: 'connecting', attempt: 1 },
    })
  })

  it('mounts an enabled entry whose connection carries env values', async () => {
    // The resolved section is deep-frozen and the plugin runtime validates its
    // config through a schema that normalizes dicts in place; the mount must
    // detach the connection instead of failing the fiber on the frozen record.
    const { controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: {
        servers: [{ enabled: true, connection: { transport: 'stdio', serverName: 'a', command: 'run-a', env: { TOKEN: 't' } } }],
      },
    })
    expect(stub.log.map(mount => mount.serverName)).toEqual(['a'])
    expect(stub.log[0]!.config).toMatchObject({ env: { TOKEN: 't' } })
    const { servers } = await controller.status()
    expect(servers[0]).toMatchObject({ serverName: 'a', status: { phase: 'connecting' } })
  })

  it('mounts a server added through a committed write', async () => {
    const { ctx, settings, controller } = await boot()
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, {
      servers: [
        stdioEntry('run-a'),
        { connection: { transport: 'streamable-http', serverName: 'b', url: 'http://localhost:3000/mcp' } },
      ],
    })
    await changed
    await settle()
    expect(stub.log.map(mount => mount.serverName)).toEqual(['a', 'b'])
    // The HTTP target rides the same status read, addressable by toggle and row.
    const { servers } = await controller.status()
    expect(servers[1]).toMatchObject({ serverName: 'b', transport: 'streamable-http', target: 'http://localhost:3000/mcp' })
  })

  it('keeps the unchanged mounts while reconciling a mixed write', async () => {
    const { ctx, settings } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    await settle()
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, {
      servers: [stdioEntry('run-a'), stdioEntry('run-b', true, 'b')],
    })
    await changed
    await settle()
    // Reconciliation runs over the whole list; only the new entry mounts.
    expect(stub.disposals).toEqual([])
    expect(stub.log.map(mount => mount.serverName)).toEqual(['a', 'b'])
  })

  it('disposes a removed server and unlists it', async () => {
    const { ctx, settings, controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, { servers: [] })
    await changed
    expect(stub.disposals).toEqual(['a'])
    expect(await controller.status()).toEqual({ servers: [] })
  })

  it('remounts a server whose connection changed', async () => {
    const { ctx, settings } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, { servers: [stdioEntry('run-a-v2')] })
    await changed
    await settle()
    expect(stub.disposals).toEqual(['a'])
    expect(stub.log.map(mount => mount.serverName)).toEqual(['a', 'a'])
    expect(stub.log[1]!.config).toMatchObject({ command: 'run-a-v2' })
  })

  it('unmounts a disabled entry but keeps it listed as disabled', async () => {
    const { ctx, settings, controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    expect(stub.log).toHaveLength(1)
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, { servers: [stdioEntry('run-a', false)] })
    await changed
    expect(stub.disposals).toEqual(['a'])
    const { servers } = await controller.status()
    expect(servers[0]).toMatchObject({
      serverName: 'a',
      target: 'run-a',
      status: { phase: 'stopped', reason: 'disabled' },
    })
  })

  it('never mounts a disabled entry', async () => {
    const { controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a', false)] },
    })
    await settle()
    expect(stub.log).toEqual([])
    const { servers } = await controller.status()
    expect(servers[0]).toMatchObject({ status: { phase: 'stopped', reason: 'disabled' } })
  })

  it('remounts a re-enabled entry with the stored connection', async () => {
    const { ctx, settings } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a', false)] },
    })
    expect(stub.log).toHaveLength(0)
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, { servers: [stdioEntry('run-a', true)] })
    await changed
    await settle()
    expect(stub.log.map(mount => mount.serverName)).toEqual(['a'])
    expect(stub.log[0]!.config).toMatchObject({ command: 'run-a' })
  })

  it('keeps an unmounted disabled entry when only its connection changes', async () => {
    const { ctx, settings } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a', false)] },
    })
    const changed = nextChange(ctx)
    await settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, { servers: [stdioEntry('run-a-v2', false)] })
    await changed
    expect(stub.log).toEqual([])
    expect(stub.disposals).toEqual([])
  })
})

describe('the status read and its invalidation', () => {
  it('mirrors mcp-client status transitions of a managed server', async () => {
    const { ctx, controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    await settle()
    let changes = 0
    const off = ctx.on('mcp-servers/change', () => { changes += 1 })
    ctx.emit('mcp-client/status', 'a', { phase: 'connected', toolCount: 3 })
    expect(changes).toBe(1)
    const { servers } = await controller.status()
    expect(servers[0]!.status).toEqual({ phase: 'connected', toolCount: 3 })
    off()
  })

  it('ignores status from a server no settings entry manages', async () => {
    const { ctx, controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    await settle()
    let changes = 0
    const off = ctx.on('mcp-servers/change', () => { changes += 1 })
    ctx.emit('mcp-client/status', 'elsewhere', { phase: 'connected', toolCount: 3 })
    expect(changes).toBe(0)
    const { servers } = await controller.status()
    expect(servers[0]!.status.phase).toBe('connecting')
    off()
  })

  it('reports an enabled entry the host never mounted as mount-failed, not healthy', async () => {
    stub.failFor.add('a')
    const { controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    await settle()
    const { servers } = await controller.status()
    expect(servers[0]!.status).toMatchObject({ phase: 'stopped', reason: 'mount-failed' })
    // The carried error is the one `ctx.plugin` threw when the unit failed to resolve.
    expect((servers[0]!.status as { error?: string }).error).toContain('invalid plugin')
  })

  it('carries a failed attempt error text into the reported status', async () => {
    const { ctx, controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    await settle()
    ctx.emit('mcp-client/status', 'a', { phase: 'retrying', attempt: 2, maxAttempts: 10, delayMs: 1000, error: 'spawn ENOENT' })
    const { servers } = await controller.status()
    expect(servers[0]!.status).toMatchObject({ phase: 'retrying', attempt: 2, error: 'spawn ENOENT' })
  })
})

describe('redacted settings views', () => {
  it('withholds env and header values while keeping the connection metadata', async () => {
    const { settings } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: {
        servers: [
          { enabled: true, connection: { transport: 'stdio', serverName: 'a', command: 'run-a', env: { GH_TOKEN: 'sekrit' } } },
          { connection: { transport: 'streamable-http', serverName: 'b', url: 'http://localhost:3000/mcp', headers: { Authorization: 'Bearer tok' } } },
        ],
      },
    })
    const [descriptor] = settings.describe({ redactSecrets: true })
    const servers = (descriptor?.value as { servers: Array<{ connection: Record<string, unknown> }> }).servers
    expect(servers[0]!.connection).toMatchObject({ serverName: 'a', command: 'run-a' })
    expect(servers[0]!.connection.env).toEqual({})
    expect(servers[1]!.connection).toMatchObject({ serverName: 'b', url: 'http://localhost:3000/mcp' })
    expect(servers[1]!.connection.headers).toEqual({})
    expect(JSON.stringify(descriptor)).not.toContain('sekrit')
    expect(JSON.stringify(descriptor)).not.toContain('Bearer tok')
    // Every removed value is enumerated, addressed by its path.
    expect(descriptor?.secrets).toEqual([
      { path: ['servers', '0', 'connection', 'env', 'GH_TOKEN'], set: true },
      { path: ['servers', '1', 'connection', 'headers', 'Authorization'], set: true },
    ])
    // The Host-facing read keeps the real values the plugin mounts with.
    const [verbatim] = settings.describe()
    expect(JSON.stringify(verbatim)).toContain('sekrit')
  })
})

describe('validation and teardown', () => {
  it('refuses a write that duplicates a server name and keeps the last good list', async () => {
    const { settings, controller } = await boot({
      [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] },
    })
    await settle()
    await expect(settings.update(MCP_SERVERS_SETTINGS_NAMESPACE, {
      servers: [stdioEntry('run-a'), { connection: { transport: 'stdio', serverName: 'a', command: 'other' } }],
    })).rejects.toThrow(/unique/)
    // The rejected write never reaches storage or reconciliation.
    await settle()
    expect(stub.disposals).toEqual([])
    const { servers } = await controller.status()
    expect(servers).toHaveLength(1)
  })

  it('disposes every managed mount when the service unloads', async () => {
    const ctx = new Context()
    ctx.provide('typert', {} as never)
    ctx.provide('tools', {} as never)
    await ctx.plugin(MemorySettings, {
      doc: {
        [MCP_SERVERS_SETTINGS_NAMESPACE]: {
          servers: [stdioEntry('run-a'), stdioEntry('run-b', true, 'b')],
        },
      },
    })
    const fiber = ctx.plugin(McpServersController)
    await fiber.await()
    await settle()
    expect(stub.log).toHaveLength(2)
    await fiber.dispose()
    await settle()
    expect([...stub.disposals].sort()).toEqual(['a', 'b'])
  })

  it('tears down a failed mount without a bridge disposer', async () => {
    stub.failFor.add('a')
    const ctx = new Context()
    ctx.provide('typert', {} as never)
    ctx.provide('tools', {} as never)
    await ctx.plugin(MemorySettings, {
      doc: { [MCP_SERVERS_SETTINGS_NAMESPACE]: { servers: [stdioEntry('run-a')] } },
    })
    const fiber = ctx.plugin(McpServersController)
    await fiber.await()
    await settle()
    expect(stub.log).toEqual([])
    // The failed mount still leaves the manager's teardown a total: the
    // placeholder disposer runs and unloads cleanly.
    await fiber.dispose()
    await settle()
    expect(stub.disposals).toEqual([])
  })
})

describe('the remote binding the gateway discovers', () => {
  it('publishes the mcpServers namespace from its service key', async () => {
    const { controller } = await boot()
    expect(controller.typertRemote.serviceKey).toBe('mcpServersController')
    expect(controller.typertRemote.namespace).toBe('mcpServers')
  })
})

describe('the composition entry the base bundle mounts', () => {
  it('declares the services its controller waits for', () => {
    expect(entryName).toBe('mcp-servers')
    expect(entryInject).toEqual(['typert', 'tools'])
  })

  it('mounts the controller service', async () => {
    const ctx = new Context()
    ctx.provide('typert', {} as never)
    ctx.provide('tools', {} as never)
    await ctx.plugin(MemorySettings, {})
    await ctx.plugin({ apply: entryApply }).await()
    await settle()
    expect(ctx.mcpServersController).toBeInstanceOf(McpServersController)
  })
})
