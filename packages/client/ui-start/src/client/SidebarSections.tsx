/**
 * Navigation rows in the sidebar body.
 *
 * The rail is navigation. Everything true of one conversation lives in the
 * Session inspector View instead — see `sections.ts`.
 *
 * @module @xlaunch/client-ui-start/SidebarSections
 */

import { useCallback, useEffect, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import { SECTIONS, type PanelId } from './sections.ts'
import { ArchivePanel, type ArchiveRow } from './RailPanels.tsx'
import {
  AutomationsPanel, PluginsPanel, TasksPanel,
  type AutomationRow, type PluginRow, type TaskRow, type WorkReading,
} from './WorkPanels.tsx'
import { Icon } from './icons.tsx'
import css from './SidebarSections.module.css'

/** What the registration supplies to these rows. */
export interface SidebarSectionsInjected {
  /** Resolve the registry-global archive set against the session list. */
  readArchive: () => readonly ArchiveRow[]
  /** Open tasks across the session list, with how much of it was readable. */
  readTasks: () => WorkReading<TaskRow>
  /** Archive one session; its checklist leaves the Tasks panel. */
  archiveSession: (id: string) => Promise<void>
  /** Scheduled runs across the session list, with how much of it was readable. */
  readAutomations: () => WorkReading<AutomationRow>
  /** Load the host's plugin inventory. */
  loadPlugins: () => Promise<readonly PluginRow[]>
  /** Select one session as current. */
  openSession: (id: string) => void
  /** Open a task with a request waiting in the composer, unsent; rejects when no task could be opened. */
  startWith: (request: string) => Promise<void>
}

/** Props composed for this slot entry. */
export type SidebarSectionsProps =
  PropsRuntime<'sidebar.sections'>
  & InjectFace<SidebarSectionsInjected>
  & PropsLocale<'start.points'>

const NO_ARCHIVE: readonly ArchiveRow[] = []
const NO_TASKS: WorkReading<TaskRow> = { rows: [], unread: 0, sessions: 0 }
const NO_AUTOMATIONS: WorkReading<AutomationRow> = { rows: [], unread: 0, sessions: 0 }

/**
 * Render the navigation rows and whichever panel one has opened.
 * @param props - the sidebar's column state, the archive reader, and the locale seat.
 * @returns the rows plus the open panel.
 */
export function SidebarSections({
  wide, readArchive, readTasks, readAutomations, loadPlugins, openSession, archiveSession, startWith, t,
}: SidebarSectionsProps) {
  const [panel, setPanel] = useState<PanelId | undefined>(undefined)
  const [archive, setArchive] = useState<readonly ArchiveRow[]>(NO_ARCHIVE)

  const [tasks, setTasks] = useState(NO_TASKS)
  const [automations, setAutomations] = useState(NO_AUTOMATIONS)

  // Each panel reads when it opens, so it shows the list as it stands now.
  useEffect(() => {
    if (panel === 'archive') setArchive(readArchive())
    if (panel === 'tasks') setTasks(readTasks())
    if (panel === 'automations') setAutomations(readAutomations())
  }, [panel, readArchive, readTasks, readAutomations])

  const close = useCallback(() => { setPanel(undefined) }, [])
  // The archive is a Host write; the panel re-reads once the Host has answered.
  const archiveTasks = useCallback((id: string) => {
    void archiveSession(id).then(() => { setTasks(readTasks()) })
  }, [archiveSession, readTasks])

  return (
    <>
      {SECTIONS.map((section) => {
        const label = t(`section.${section.id}`)
        return (
          <button
            key={section.id}
            type="button"
            className={wide ? css['row'] : `${css['row']} ${css['rail']}`}
            title={label}
            onClick={() => { setPanel(section.id) }}
          >
            <span className={css['icon']} aria-hidden="true">
              <Icon name={section.id} />
            </span>
            {wide ? <span className={css['label']}>{label}</span> : null}
          </button>
        )
      })}
      <TasksPanel
        open={panel === 'tasks'}
        onClose={close}
        reading={tasks}
        onOpenSession={openSession}
        onArchive={archiveTasks}
        t={t}
      />
      <AutomationsPanel
        open={panel === 'automations'}
        onClose={close}
        reading={automations}
        onOpenSession={openSession}
        onRequest={startWith}
        t={t}
      />
      <PluginsPanel open={panel === 'plugins'} onClose={close} load={loadPlugins} t={t} />
      <ArchivePanel
        open={panel === 'archive'}
        onClose={close}
        rows={archive}
        onOpenSession={openSession}
        t={t}
      />
    </>
  )
}
