/**
 * Files tool plugin, browser half: one workbench tool showing the session's
 * workspace as a tree and one file's text.
 *
 * It reads through the `files` Remote, which confines every request to a
 * registered workspace, and listens to `ctx.workbench` for a file the
 * transcript asked to show.
 *
 * @module @xlaunch/client-ui-workbench-files
 */

import type { Context as ClientContext } from '@xlaunch/cordis'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@xlaunch/client-locale/client'
// Type-only: the 'workbench.tool' SlotMap row and ctx.workbench.
import type {} from '@xlaunch/client-ui-workbench/client'
// Type-only: the `useWorkspaces` standard prop.
import type {} from '@xlaunch/client-ui-workspace/client'
import type {} from '@xlaunch/client-ui-renderer/client'
import type {} from '@xlaunch/client-ui-session/client'
import { FilesTool, type FilesToolInjected } from './FilesTool.tsx'
import { en, NS, zh, type WorkbenchFilesKey } from './locales.ts'

declare module '@xlaunch/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Files tool copy. */
    'workbench.files': WorkbenchFilesKey
  }
}

/** Required services: slots, locale, the workbench face, and the files and session Remotes. */
export const inject = ['slots', 'locale', 'workbench', 'remote', 'remote.files', 'remote.session']

/**
 * Register the dictionaries and the Files workbench tool.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-workbench-files: dictionaries')
  const t = ctx.locale.bind(NS)
  const files = ctx.remote.files

  /** Unwrap a Remote result, raising the failure the tool should show. */
  const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: { code: string; message: string } }): T => {
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
    return result.value
  }

  ctx.slots.inject('workbench.tool', () => ctx.slots.register({
    name: 'workbench.tool',
    id: 'files',
    order: 20,
    locale: NS,
    label: () => t('tool'),
    inject: (): FilesToolInjected => ({
      hooks: { workbenchFocus: ctx.workbench.focus },
      list: async (workspaceId, path) => unwrap(await files.list({ workspaceId, path })),
      read: async (workspaceId, path) => unwrap(await files.read({ workspaceId, path })),
      openExternally: async (absolutePath) => {
        unwrap(await ctx.remote.session.openWorkspacePath({ path: absolutePath }))
      },
    }),
  }, FilesTool))
}
