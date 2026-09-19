/**
 * The Apps workbench tool: every application the host found installed, each
 * one a button that opens the session's workspace in it — a terminal, a file
 * manager, an editor, a Git client.
 *
 * This is the same catalog and the same launch the header's split button uses.
 * The header keeps the one remembered application a click away; the tool lays
 * the whole catalog out, so reaching for a second application is not a menu
 * dive.
 *
 * @module @xlaunch/client-ui-open-in-app/OpenInAppTool
 */

import { useState } from 'react'
import type { ObservableSnapshot } from '@xlaunch/client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type {} from '@xlaunch/client-ui-workbench/client'
import { APP_LABEL_KEY, AppIcon } from './OpenInAppAction.tsx'
import { NS, type OpenInAppKey } from './locales.ts'
import css from './OpenInAppTool.module.css'

/** What the registration supplies to the tool. */
export interface OpenInAppToolInjected {
  hooks: { openInAppApps: ObservableSnapshot<readonly string[] | null> }
  launch: (appId: string, path: string) => Promise<void>
  iconUrl: (appId: string) => string
}

/** Props composed for this workbench tool. */
export type OpenInAppToolProps =
  PropsRuntime<'workbench.tool'>
  & PropsLocale<typeof NS>
  & InjectFace<OpenInAppToolInjected>

/** Outcome of the last launch, shown beside the application it belongs to. */
type Outcome = { appId: string; state: 'busy' } | { appId: string; state: 'failed'; message: string }

/**
 * Render the Apps tool.
 * @param props - the session, the installed catalog, the launch action and the locale seat.
 * @returns the tool.
 */
export function OpenInAppTool({ sessionId, useSessions, useOpenInAppApps, launch, iconUrl, t }: OpenInAppToolProps) {
  const cwd = useSessions(state => (sessionId === undefined ? undefined : state.byId[sessionId]?.cwd))
  const available = useOpenInAppApps(apps => apps)
  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined)

  if (sessionId === undefined || cwd === undefined || cwd === '') {
    return <p className={css['note']}>{t('tool.noSession')}</p>
  }
  // null is "the host has not answered yet"; an empty list is its answer.
  if (available === null) return <p className={css['note']}>{t('tool.loading')}</p>

  const apps = available
    .map(id => ({ id, labelKey: APP_LABEL_KEY[id] }))
    .filter((entry): entry is { id: string; labelKey: OpenInAppKey } => entry.labelKey !== undefined)
  if (apps.length === 0) return <p className={css['note']}>{t('tool.none')}</p>

  return (
    <div className={css['root']}>
      <p className={css['path']} title={cwd}>{cwd}</p>
      <ul className={css['list']}>
        {apps.map((entry) => {
          const mine = outcome?.appId === entry.id ? outcome : undefined
          return (
            <li key={entry.id}>
              <button
                type="button"
                className={css['app']}
                disabled={mine?.state === 'busy'}
                onClick={() => {
                  setOutcome({ appId: entry.id, state: 'busy' })
                  launch(entry.id, cwd).then(
                    () => { setOutcome(current => (current?.appId === entry.id ? undefined : current)) },
                    (cause: unknown) => {
                      setOutcome({
                        appId: entry.id,
                        state: 'failed',
                        message: cause instanceof Error ? cause.message : String(cause),
                      })
                    },
                  )
                }}
              >
                <AppIcon id={entry.id} url={iconUrl(entry.id)} size={22} />
                <span className={css['label']}>{t(entry.labelKey)}</span>
                <span className={css['hint']}>{mine?.state === 'busy' ? t('tool.opening') : t('tool.open')}</span>
              </button>
              {mine?.state === 'failed' ? <p className={css['error']}>{mine.message}</p> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
