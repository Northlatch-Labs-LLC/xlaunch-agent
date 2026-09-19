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
import { WorkbenchPanel } from './WorkbenchPanel.tsx'
import { WorkbenchToggle, type WorkbenchToggleInjected } from './WorkbenchToggle.tsx'

export type { WorkbenchTool, WorkbenchToolOwnerProps } from './contract.ts'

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
    const unchanged = current.length === next.length
      && current.every((tool, index) => tool.id === next[index]?.id && tool.label === next[index]?.label)
    if (!unchanged) workbenchTools.set(next)
  }

  ctx.slots.inject('workbench', () => ctx.slots.register({
    name: 'workbench',
    locale: NS,
    children: { 'workbench.tool': { kind: 'list', scope: 'session-maybe' } },
    inject: (): WorkbenchPanelInjected => ({ hooks: { workbenchTools } }),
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
}
