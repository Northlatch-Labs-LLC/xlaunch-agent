/**
 * The rail's cross-session panels: Tasks, Automations and Plugins.
 *
 * Each answers "across all my work" rather than "in this conversation", which
 * is why they sit in the rail while the per-conversation versions live in the
 * Session inspector.
 *
 * Tasks and Automations read values the host projects per session, and the
 * session list carries those only for sessions the host has already folded.
 * A session it has not is counted and named as "not read yet": an unread
 * session is never shown as a session with nothing in it.
 *
 * @module @xlaunch/client-ui-start/WorkPanels
 */

import { useEffect, useState } from 'react'
import { Modal } from '@xlaunch/client-ui-primitives'
import type { TranslateNS } from '@xlaunch/client-ui-slots'
import { NewAutomation } from './NewAutomation.tsx'
import css from './RailPanels.module.css'

/** One open task, with the session it belongs to. */
export interface TaskRow {
  readonly sessionId: string
  readonly sessionTitle: string
  /** The project folder the session worked in, when the host knows it. */
  readonly cwd?: string
  /** Whether the session's agent is running now; a checklist of an ended session is history. */
  readonly running: boolean
  readonly content: string
  readonly status: string
}

/** One scheduled run, with the session it belongs to. */
export interface AutomationRow {
  readonly id: string
  readonly sessionId: string
  readonly sessionTitle: string
  readonly prompt: string
  readonly kind: 'every' | 'once'
  readonly everySeconds?: number
  readonly scheduledAt: string
}

/** A cross-session reading, with how much of the session list it covers. */
export interface WorkReading<Row> {
  readonly rows: readonly Row[]
  /** Sessions whose projected values the list did not carry. */
  readonly unread: number
  /** Sessions in the list altogether. */
  readonly sessions: number
}

/** One mounted plugin row. */
export interface PluginRow {
  readonly id: string
  readonly moduleName: string
  readonly enabled: boolean
  /** Lifecycle phase the host reports; null while the row has no fiber. */
  readonly phase: string | null
}

/** The plugin inventory, or why it could not be read. */
export type PluginReading =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly rows: readonly PluginRow[] }
  | { readonly state: 'failed'; readonly message: string }

type T = TranslateNS<'start.points'>

/** Group rows under the session they belong to, keeping first-seen order. */
function bySession<Row extends { sessionId: string; sessionTitle: string; cwd?: string; running?: boolean }>(
  rows: readonly Row[],
): { sessionId: string; title: string; cwd?: string; running: boolean; rows: Row[] }[] {
  const groups = new Map<string, { sessionId: string; title: string; cwd?: string; running: boolean; rows: Row[] }>()
  for (const row of rows) {
    const group = groups.get(row.sessionId) ?? {
      sessionId: row.sessionId,
      title: row.sessionTitle,
      ...row.cwd === undefined ? {} : { cwd: row.cwd },
      running: row.running ?? true,
      rows: [],
    }
    group.rows.push(row)
    groups.set(row.sessionId, group)
  }
  return [...groups.values()]
}

/** The line saying how much of the session list a reading covers. */
function Coverage({ reading, t }: { reading: WorkReading<unknown>; t: T }) {
  if (reading.unread === 0) return null
  return (
    <p className={css['note']}>
      {t('panel.coverage', { unread: reading.unread, sessions: reading.sessions })}
    </p>
  )
}

/** The last segment of a folder path, for a label; the full path stays in the title. */
function folderName(path: string): string {
  const parts = path.split(/[\\/]/).filter(part => part !== '')
  return parts[parts.length - 1] ?? path
}

/**
 * Render the Tasks panel: the agents' own checklists, session by session,
 * filtered to one project folder on request. Nothing here runs: a checklist
 * is what an agent wrote down, so the two actions are to open the session
 * or to archive it, which takes its checklist off this panel.
 * @param props - open state, close action, the reading, the open and archive actions, and the locale seat.
 * @returns the dialog.
 */
export function TasksPanel({ open, onClose, reading, onOpenSession, onArchive, t }: {
  open: boolean
  onClose: () => void
  reading: WorkReading<TaskRow>
  onOpenSession: (id: string) => void
  onArchive: (id: string) => void
  t: T
}) {
  const [folder, setFolder] = useState<string>('')
  const folders = [...new Set(reading.rows.map(row => row.cwd).filter((cwd): cwd is string => cwd !== undefined))].sort()
  const groups = bySession(folder === '' ? reading.rows : reading.rows.filter(row => row.cwd === folder))
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('panel.tasks.title')}
      closeLabel={t('panel.close')}
      description={t('panel.tasks.intro')}
      contentClassName={css['content'] ?? ''}
    >
      {folders.length > 1 ? (
        <label className={css['filter']}>
          <span>{t('panel.tasks.folder')}</span>
          <select id="tasks-folder" value={folder} onChange={(event) => { setFolder(event.target.value) }}>
            <option value="">{t('panel.tasks.folder.all')}</option>
            {folders.map(path => <option key={path} value={path} title={path}>{folderName(path)}</option>)}
          </select>
        </label>
      ) : null}
      {groups.length === 0 ? <p className={css['note']}>{t('panel.tasks.railEmpty')}</p> : null}
      {groups.map(group => (
        <section key={group.sessionId} className={css['group']}>
          <div className={css['head']}>
            <button
              type="button"
              className={css['groupTitle']}
              onClick={() => { onOpenSession(group.sessionId); onClose() }}
            >
              {group.title}
            </button>
            {group.running ? null : <span className={css['status']}>{t('panel.tasks.ended')}</span>}
            <button type="button" className={css['rowButton']} onClick={() => { onArchive(group.sessionId) }}>
              {t('panel.tasks.archive')}
            </button>
          </div>
          {group.cwd === undefined ? null : <p className={css['note']} title={group.cwd}>{folderName(group.cwd)}</p>}
          <ul className={css['list']}>
            {group.rows.map((task, index) => (
              <li key={`${index}-${task.content}`} className={css['task']} data-status={task.status}>
                <span className={css['status']}>{task.status}</span>
                <span>{task.content}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Coverage reading={reading} t={t} />
    </Modal>
  )
}

/**
 * Render the Automations panel: scheduled runs across sessions.
 * @param props - open state, close action, the reading, the reopen action and the locale seat.
 * @returns the dialog.
 */
export function AutomationsPanel({ open, onClose, reading, onOpenSession, onRequest, t }: {
  open: boolean
  onClose: () => void
  reading: WorkReading<AutomationRow>
  onOpenSession: (id: string) => void
  /** Open a task with a request waiting in the composer; rejects when none could be opened. */
  onRequest: (request: string) => Promise<void>
  t: T
}) {
  const groups = bySession(reading.rows)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('panel.automations.title')}
      closeLabel={t('panel.close')}
      description={t('panel.automations.rail')}
      contentClassName={css['content'] ?? ''}
    >
      {groups.length === 0 ? <p className={css['note']}>{t('panel.automations.railEmpty')}</p> : null}
      {groups.map(group => (
        <section key={group.sessionId} className={css['group']}>
          <button
            type="button"
            className={css['groupTitle']}
            onClick={() => { onOpenSession(group.sessionId); onClose() }}
          >
            {group.title}
          </button>
          <ul className={css['list']}>
            {group.rows.map(run => (
              <li key={run.id} className={css['task']}>
                <span className={css['status']}>
                  {run.kind === 'every'
                    ? t('panel.automations.every', { seconds: run.everySeconds ?? 0 })
                    : t('panel.automations.once')}
                </span>
                <span>{run.prompt}</span>
                <time className={css['when']} dateTime={run.scheduledAt}>
                  {new Date(run.scheduledAt).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Coverage reading={reading} t={t} />
      <h3 className={css['groupTitle']}>{t('automation.new')}</h3>
      <NewAutomation
        t={t}
        onRequest={async (request) => {
          await onRequest(request)
          onClose()
        }}
      />
    </Modal>
  )
}

/**
 * Render the Plugins panel: every plugin row this harness mounts, its state,
 * and the door to where a row is configured.
 * @param props - open state, close action, the inventory loader, the settings door and the locale seat.
 * @returns the dialog.
 */
export function PluginsPanel({ open, onClose, load, t }: {
  open: boolean
  onClose: () => void
  load: () => Promise<readonly PluginRow[]>
  t: T
}) {
  const [reading, setReading] = useState<PluginReading>({ state: 'loading' })
  const [filter, setFilter] = useState('')

  useEffect(() => {
    if (!open) return
    let live = true
    setReading({ state: 'loading' })
    load().then(
      (rows) => { if (live) setReading({ state: 'ready', rows }) },
      (cause: unknown) => {
        if (live) setReading({ state: 'failed', message: cause instanceof Error ? cause.message : String(cause) })
      },
    )
    return () => { live = false }
  }, [open, load])

  const rows = reading.state === 'ready'
    ? reading.rows.filter(row => row.moduleName.toLowerCase().includes(filter.trim().toLowerCase()))
    : []
  const enabled = reading.state === 'ready' ? reading.rows.filter(row => row.enabled).length : 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('panel.plugins.title')}
      closeLabel={t('panel.close')}
      description={t('panel.plugins.intro')}
      contentClassName={css['content'] ?? ''}
    >
      {reading.state === 'loading' ? <p className={css['note']}>{t('panel.loading')}</p> : null}
      {reading.state === 'failed' ? <p className={css['error']}>{reading.message}</p> : null}
      {reading.state === 'ready'
        ? (
          <>
            <p className={css['note']}>
              {t('panel.plugins.count', { enabled, total: reading.rows.length })}
            </p>
            <input
              className={css['filter']}
              type="search"
              value={filter}
              placeholder={t('panel.plugins.filter')}
              aria-label={t('panel.plugins.filter')}
              onChange={(event) => { setFilter(event.target.value) }}
            />
            <ul className={css['list']}>
              {rows.map(row => (
                <li key={row.id} className={css['plugin']}>
                  <span className={css['pluginName']}>{row.moduleName}</span>
                  <span className={css['status']} data-on={row.enabled || undefined}>
                    {row.enabled ? (row.phase ?? t('panel.plugins.enabled')) : t('panel.plugins.disabled')}
                  </span>
                </li>
              ))}
            </ul>
            {rows.length === 0 ? <p className={css['note']}>{t('panel.plugins.noMatch')}</p> : null}
          </>
        )
        : null}
    </Modal>
  )
}
