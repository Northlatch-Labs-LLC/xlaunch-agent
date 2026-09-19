/**
 * Browser tool plugin, browser half: one workbench tool beside the conversation,
 * showing the host browser, with the operator's clicks and keys forwarded to
 * the same page the agent drives.
 *
 * The tool owns no page state. The host holds the page; the tool streams its
 * viewport while on screen and forwards input, so there is no mirror to drift.
 *
 * @module @xlaunch/client-ui-browser
 */

import type { Context as ClientContext } from '@xlaunch/cordis'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@xlaunch/client-locale/client'
// Type-only: the 'workbench.tool' SlotMap row, declared by its owning package.
import type {} from '@xlaunch/client-ui-workbench/client'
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

/** Required services: the slot registry, the locale service, and the browser Remote. */
export const inject = ['slots', 'locale', 'remote', 'remote.browser']

/**
 * Register the dictionaries and the Browser workbench tool.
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

  ctx.slots.inject('workbench.tool', () => ctx.slots.register({
    name: 'workbench.tool',
    id: 'browser',
    order: 10,
    locale: NS,
    label: () => t('view'),
    inject: (): BrowserPaneInjected => ({
      pages: async owner => unwrap(await browser.list({ owner })).pages,
      open: async (owner, url) => unwrap(await browser.open({ owner, url })),
      navigate: async (pageId, url) => unwrap(await browser.navigate({ pageId, url })),
      clickAt: async (pageId, x, y) => unwrap(await browser.clickAt({ pageId, x, y })),
      typeText: async (pageId, text) => unwrap(await browser.typeText({ pageId, text })),
      press: async (pageId, key) => unwrap(await browser.press({ pageId, key })),
      liveFrame: async pageId => unwrap(await browser.liveFrame({ pageId })),
      close: async (pageId) => { unwrap(await browser.close({ pageId })) },
    }),
  }, BrowserPane))
}
