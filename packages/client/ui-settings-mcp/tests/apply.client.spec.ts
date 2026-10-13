/** What the browser half registers, and that it all leaves with the fiber. */

import { Context } from '@xlaunch/cordis'
import { describe, expect, it, vi } from 'vitest'
import { resolveSlotLabel } from '@xlaunch/client-ui-slots'
import { SlotRegistry } from '@xlaunch/client-ui-renderer/client'
import { RemoteError, TestRemote } from '@xlaunch/client-test-runtime'
import { LocaleRuntime } from '@xlaunch/client-locale/client'
import { apply as settingsApply, inject as settingsInject } from '@xlaunch/client-ui-settings/client'
import { apply, inject } from '@xlaunch/client-ui-settings-mcp/client'
import type { McpServersSectionInjected } from '@xlaunch/client-ui-settings-mcp/client'
import { McpServersSettingsController } from '../src/client/mcp-servers-controller.ts'
import { apply as hostApply } from '../src/index.ts'

// These specs assert the shipped Chinese copy. The lane has no jsdom `window`,
// so browser-language detection never runs and a fresh LocaleRuntime opens on
// FALLBACK_LOCALE (en); bench stages zh explicitly on the locale instead.

/**
 * @param options.served - whether the Host describes the `mcp-servers` namespace.
 * @param options.status - what the `mcpServers.status` Remote answers.
 */
async function bench(options: {
  served?: boolean
  status?: () => Promise<unknown>
} = {}) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const locale = new LocaleRuntime(ctx)
  locale.setLocale('zh')
  ctx.provide('locale', locale)
  const status = vi.fn(options.status ?? (() => Promise.resolve({
    ok: false,
    error: new RemoteError('gateway/internal', 'no provider', {}),
  })))
  const describeSettings = vi.fn(() => Promise.resolve(options.served === false
    ? {
      ok: true,
      value: {
        writable: true,
        hasDocument: true,
        namespaces: [],
      },
    }
    : {
      ok: true,
      value: {
        writable: true,
        hasDocument: true,
        namespaces: [{
          ns: 'mcp-servers', schema: {}, value: {}, applies: 'live', secrets: [], revision: 0,
        }],
      },
    }))
  const remote = new TestRemote(ctx, {
    mcpServers: { status },
    settings: { describe: describeSettings },
  })
  await ctx.plugin({ inject: [...settingsInject], apply: settingsApply }).await()
  return { ctx, slots: ctx.get('slots') as SlotRegistry, status, describeSettings, remote }
}

function declareRoot(slots: SlotRegistry): () => void {
  return slots.register({
    name: 'root',
    children: { 'settings.section': { kind: 'list', scope: 'root' } },
  } as never, () => null)
}

describe('ui-settings-mcp apply', () => {
  it('keeps the host Loader entry inert', () => {
    expect(hostApply).not.toThrow()
  })

  it('declares the services it uses, manager included', () => {
    expect(inject).toEqual(['slots', 'locale', 'remote', 'remote.mcpServers', 'settingsScope'])
  })

  it('registers one MCP Servers section keyed for the settings nav', async () => {
    const { ctx, slots } = await bench()
    declareRoot(slots)

    await ctx.plugin({ inject: [...inject], apply }).await()

    const sections = slots.entries('settings.section')
    expect(sections.map(entry => entry.options.id)).toEqual(['mcp-servers'])
    expect(sections[0]!.options).toMatchObject({ id: 'mcp-servers', order: 35 })
    // The nav label is a locale-following thunk; owners resolve it at read time.
    expect(resolveSlotLabel(sections[0]!.options.label)).toBe('MCP 服务器')
  })

  it('injects the section face: one snapshot store plus its four actions', async () => {
    const { ctx, slots } = await bench()
    declareRoot(slots)
    await ctx.plugin({ inject: [...inject], apply }).await()

    const section = slots.entries('settings.section')[0]!
    const face = (section.inject as unknown as () => McpServersSectionInjected)()
    expect(Object.keys(face.hooks)).toEqual(['mcpServers'])
    expect(Object.keys(face).filter(key => key !== 'hooks').sort())
      .toEqual(['add', 'reload', 'remove', 'setEnabled'])
    await vi.waitFor(() => {
      expect(face.hooks.mcpServers.getSnapshot().status.kind).toBe('failed')
    })
  })

  it('serves a ready status when the manager answers', async () => {
    const { ctx, slots, status } = await bench({
      status: () => Promise.resolve({
        ok: true as const,
        value: {
          servers: [{
            serverName: 'a', transport: 'stdio' as const, target: 'run',
            status: { phase: 'connected' as const, toolCount: 1 },
          }],
        },
      }),
    })
    declareRoot(slots)
    await ctx.plugin({ inject: [...inject], apply }).await()

    await vi.waitFor(() => { expect(status).toHaveBeenCalledTimes(1) })
    const face = (slots.entries('settings.section')[0]!.inject as unknown as () => McpServersSectionInjected)()
    await vi.waitFor(() => {
      expect(face.hooks.mcpServers.getSnapshot().status).toEqual({
        kind: 'ready',
        servers: [{ serverName: 'a', transport: 'stdio', target: 'run', status: { phase: 'connected', toolCount: 1 } }],
      })
    })
  })

  it('routes the injected face actions to the section controller', async () => {
    const reload = vi.spyOn(McpServersSettingsController.prototype, 'reload')
    const add = vi.spyOn(McpServersSettingsController.prototype, 'add')
    const remove = vi.spyOn(McpServersSettingsController.prototype, 'remove')
    const setEnabled = vi.spyOn(McpServersSettingsController.prototype, 'setEnabled')
    const { ctx, slots } = await bench()
    declareRoot(slots)
    await ctx.plugin({ inject: [...inject], apply }).await()

    const face = (slots.entries('settings.section')[0]!.inject as unknown as () => McpServersSectionInjected)()
    face.reload()
    void face.add({ transport: 'stdio', serverName: 'a', command: 'run' })
    face.remove('a')
    face.setEnabled('a', false)
    expect(reload).toHaveBeenCalled()
    expect(add).toHaveBeenCalledWith({ transport: 'stdio', serverName: 'a', command: 'run' })
    expect(remove).toHaveBeenCalledWith('a')
    expect(setEnabled).toHaveBeenCalledWith('a', false)
  })

  it('re-reads the connection states when the Host reports one moved', async () => {
    const { ctx, slots, status, remote } = await bench()
    declareRoot(slots)
    await ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(status).toHaveBeenCalledTimes(1) })

    remote.emit('mcp-servers/change', [])

    await vi.waitFor(() => { expect(status).toHaveBeenCalledTimes(2) })
  })

  it('registers into a declaration that arrives after apply', async () => {
    const { ctx, slots } = await bench()
    await ctx.plugin({ inject: [...inject], apply }).await()

    declareRoot(slots)

    await vi.waitFor(() => { expect(slots.entries('settings.section')).toHaveLength(1) })
  })

  it('collapses every contribution on teardown', async () => {
    const { ctx, slots } = await bench()
    declareRoot(slots)
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(slots.entries('settings.section')).toHaveLength(1)

    await fiber.dispose()

    expect(slots.entries('settings.section')).toHaveLength(0)
  })
})
