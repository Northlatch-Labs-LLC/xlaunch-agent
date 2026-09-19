/**
 * Browser pane plugin, browser half: one View tab beside Chat and Trajectory
 * showing the host browser, with the operator's clicks and keys forwarded to
 * the same page the agent drives.
 *
 * The pane owns no page state. Every action returns the page as it now stands
 * and the pane pulls a fresh frame, so there is never a rendered screenshot of
 * one moment paired with a click resolved against another.
 *
 * @module @xlaunch/client-ui-browser
 */

import type { Context as ClientContext } from '@xlaunch/cordis'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@xlaunch/client-locale/client'
// Type-only: the 'conversation.view' SlotMap row, declared by its owning package.
import type {} from '@xlaunch/client-ui-conversation/client'
import type {} from '@xlaunch/client-ui-renderer/client'
import type {} from '@xlaunch/client-ui-session/client'
import { BrowserPane, type BrowserPaneInjected } from './BrowserPane.tsx'
import { en, NS, zh, type BrowserPaneKey } from './locales.ts'

declare module '@xlaunch/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Browser pane copy. */
    'browser.pane': BrowserPaneKey
  }
}

/**
 * The surface every pane page belongs to.
 *
 * One owner for the whole harness UI rather than one per session: an operator
 * who opens a site, switches session, and comes back expects their page to
 * still be there.
 */
const PANE_OWNER = 'harness-pane'

/** Required services: the slot registry, the locale service, and the browser Remote. */
export const inject = ['slots', 'locale', 'remote', 'remote.browser']

/**
 * Register the dictionaries and the Browser View tab.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-browser: dictionaries')

  const browser = ctx.remote.browser

  /** Unwrap a Remote result, raising the failure the pane should show. */
  const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: { code: string; message: string } }): T => {
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
    return result.value
  }

  // Registration-time text reads through the bound translate as a thunk, so
  // the tab label follows the active locale without re-registration.
  const t = ctx.locale.bind(NS)

  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'browser',
    order: 30,
    locale: NS,
    label: () => t('view'),
    inject: (): BrowserPaneInjected => ({
      pages: async () => unwrap(await browser.list({ owner: PANE_OWNER })).pages,
      open: async url => unwrap(await browser.open({ owner: PANE_OWNER, url })),
      navigate: async (pageId, url) => unwrap(await browser.navigate({ pageId, url })),
      clickAt: async (pageId, x, y) => unwrap(await browser.clickAt({ pageId, x, y })),
      typeText: async (pageId, text) => unwrap(await browser.typeText({ pageId, text })),
      press: async (pageId, key) => unwrap(await browser.press({ pageId, key })),
      frame: async pageId => unwrap(await browser.frame({ pageId })),
      close: async (pageId) => { unwrap(await browser.close({ pageId })) },
    }),
  }, BrowserPane))
}
