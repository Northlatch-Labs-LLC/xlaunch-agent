/**
 * Workbench plugin, browser half: the operator's right-hand panel.
 *
 * Three registrations. The panel takes the frame's `workbench` seat and
 * declares `workbench.tool`, the list other plugins add tools to. The header
 * button toggles the column through `ctx.layout`. The tool directory is
 * projected from the slot registry, so a tool mounted or unmounted at runtime
 * appears on the strip without the panel knowing who owns it.
 *
 * @module @xlaunch/client-ui-workbench
 */

import type { Context as ClientContext } from '@xlaunch/cordis'
import { createSnapshotStore } from '@xlaunch/client-store'
import { resolveSlotLabel } from '@xlaunch/client-ui-slots'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@xlaunch/client-locale/client'
// Type-only: the header utilities SlotMap row, declared by its owning package.
import type {} from '@xlaunch/client-ui-conversation/client'
// Type-only: the `workbench` SlotMap row and ctx.layout.
import type {} from '@xlaunch/client-ui-layout/client'
import type {} from '@xlaunch/client-ui-renderer/client'
import type {} from '@xlaunch/client-ui-session/client'
import type { WorkbenchPanelInjected, WorkbenchTool } from './contract.ts'
import { en, NS, zh, type WorkbenchKey } from './locales.ts'
import { WorkbenchController, type IWorkbench } from './service.ts'
import { TOOL_PREF_KEY, WorkbenchPanel } from './WorkbenchPanel.tsx'
import { WorkbenchEdgeTab, type WorkbenchEdgeTabInjected } from './WorkbenchEdgeTab.tsx'
import { WorkbenchToggle, type WorkbenchToggleInjected } from './WorkbenchToggle.tsx'

export type { WorkbenchTool, WorkbenchToolOwnerProps } from './contract.ts'
export type { IWorkbench, WorkbenchFocus } from './service.ts'

/**
 * Unwrap a Typert Remote call result, throwing a structured `code: message` error on failure.
 * @param result - ok/error envelope returned by a Typert Remote stub method.
 * @returns the unwrapped success value.
 */
export function unwrapRemote<T>(result: { ok: true; value: T } | { ok: false; error: { code: string; message: string } }): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.value
}

declare module '@xlaunch/cordis' {
  interface Context {
    /** The operator's workbench: select a tool, or open the panel on a file. */
    workbench: IWorkbench
  }
}

declare module '@xlaunch/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Workbench copy. */
    'workbench': WorkbenchKey
  }
}

/** Required services: the slot registry, the locale service and the layout face. */
export const inject = ['slots', 'locale', 'layout']

/**
 * Register the dictionaries, the panel, and the header toggle.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-workbench: dictionaries')
  const t = ctx.locale.bind(NS)

  const readTools = (): WorkbenchTool[] => {
    const tools: WorkbenchTool[] = []
    for (const entry of ctx.slots.entries('workbench.tool')) {
      /* v8 ignore next -- list registration validates id at load. */
      if (entry.options.id === undefined) continue
      tools.push({ id: entry.options.id, label: resolveSlotLabel(entry.options.label) ?? entry.options.id })
    }
    return tools
  }
  const workbenchTools = createSnapshotStore<readonly WorkbenchTool[]>([])
  const refresh = (): void => {
    const current = workbenchTools.getSnapshot()
    const next = readTools()
    // at() keeps the in-range read honest for both tsc (indexed access may be
    // undefined here) and the lint's type view.
    const unchanged = current.length === next.length
      && current.every((tool, index) => {
        const incoming = next.at(index)
        return incoming !== undefined && incoming.id === tool.id && incoming.label === tool.label
      })
    if (!unchanged) workbenchTools.set(next)
  }

  const workbench = new WorkbenchController(() => { ctx.layout.openWorkbench() })
  // The last tool the operator used comes back after a reload.
  try {
    const stored = localStorage.getItem(TOOL_PREF_KEY)
    if (stored !== null) workbench.select(stored)
  } catch { /* preference only */ }
  ctx.effect(() => {
    const dispose = ctx.reflect.provide('workbench', workbench)
    // provide()'s disposer settles asynchronously; teardown is fire-and-forget.
    return () => { void dispose() }
  }, 'ui-workbench: service')

  ctx.slots.inject('workbench', () => ctx.slots.register({
    name: 'workbench',
    locale: NS,
    children: { 'workbench.tool': { kind: 'list', scope: 'session-maybe' } },
    inject: (): WorkbenchPanelInjected => ({
      hooks: { workbenchTools, workbenchSelection: workbench.selection },
      select: (toolId) => { workbench.select(toolId) },
      reportVisible: (visible) => { workbench.visible.set(visible) },
    }),
  }, WorkbenchPanel))

  ctx.effect(() => {
    const offSlots = ctx.slots.subscribe('workbench.tool', refresh)
    const offLocale = ctx.locale.subscribe(refresh)
    refresh()
    return () => { offSlots(); offLocale() }
  }, 'ui-workbench: tool directory')

  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'workbench-toggle',
    order: 20,
    locale: NS,
    label: () => t('toggle'),
    inject: (): WorkbenchToggleInjected => ({ toggle: () => { ctx.layout.toggleWorkbench() } }),
  }, WorkbenchToggle))

  // The start screen has no session header, so the header button alone would
  // leave the panel unreachable there. The edge tab is always within reach
  // while the panel is closed and steps aside once it is open.
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'workbench-edge-tab',
    order: 10,
    locale: NS,
    inject: (): WorkbenchEdgeTabInjected => ({
      hooks: { workbenchVisible: workbench.visible },
      open: () => { ctx.layout.openWorkbench() },
    }),
  }, WorkbenchEdgeTab))
}
