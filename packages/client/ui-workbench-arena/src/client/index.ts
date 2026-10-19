/**
 * Arena tool plugin, browser half: one workbench tool where subagent personas
 * compete on a brief under the operator's eye.
 *
 * The tool reads and drives the match through the `arena` Remote namespace
 * (the host ArenaController). It owns no state of the match itself: the poll
 * refreshes the snapshot, and every control call re-reads on settle.
 *
 * @module @xlaunch/client-ui-workbench-arena
 */

import type { Context as ClientContext } from '@xlaunch/cordis'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@xlaunch/client-locale/client'
// Type-only: the 'workbench.tool' SlotMap row and ctx.workbench.
import type {} from '@xlaunch/client-ui-workbench/client'
// Type-only: the slots service Context merge (ctx.slots) and the SlotMap rows.
import type {} from '@xlaunch/client-ui-slots'
// Type-only: the renderer's Context merges.
import type {} from '@xlaunch/client-ui-renderer/client'
// Type-only: the arena Remote namespace's generated wire vocabulary — this
// is the module that augments TypertRemoteNamespaceMap with 'arena'.
import type {} from '@xlaunch/api-arena-controller/remote'
import { ArenaTool } from './ArenaTool.tsx'
import { en, NS, zh, type WorkbenchArenaKey } from './locales.ts'

declare module '@xlaunch/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Arena tool copy. */
    'workbench.arena': WorkbenchArenaKey
  }
}

/** Required services: slots, locale, the workbench face, and the arena Remote. */
export const inject = ['slots', 'locale', 'workbench', 'remote', 'remote.arena']

/**
 * Register the dictionaries and the Arena workbench tool.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-workbench-arena: dictionaries')
  const t = ctx.locale.bind(NS)
  const arena = ctx.remote.arena

  /** Unwrap a Remote result, raising the failure the tool should show. */
  const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: { code: string; message: string } }): T => {
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
    return result.value
  }

  ctx.slots.inject('workbench.tool', () => ctx.slots.register({
    name: 'workbench.tool',
    id: 'arena',
    order: 30,
    locale: NS,
    label: () => t('tool'),
    inject: () => ({
      start: async (brief: string, parentAgentId: string, personas?: readonly string[]) => {
        unwrap(await arena.start({ brief, parentAgentId, ...(personas === undefined ? {} : { personas }) }))
      },
      state: async () => unwrap(await arena.state()),
      eliminate: async (competitor: string) => {
        unwrap(await arena.eliminate({ competitor }))
      },
      judge: async (winner: string) => (unwrap(await arena.judge({ winner }))).record,
      stop: async () => {
        unwrap(await arena.stop({}))
      },
    }),
  }, ArenaTool))
}
