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
import css from './SidebarSections.module.css'

/** What the registration supplies to these rows. */
export interface SidebarSectionsInjected {
  /** Resolve the registry-global archive set against the session list. */
  readArchive: () => readonly ArchiveRow[]
  /** Select one session as current. */
  openSession: (id: string) => void
}

/** Props composed for this slot entry. */
export type SidebarSectionsProps =
  PropsRuntime<'sidebar.sections'>
  & InjectFace<SidebarSectionsInjected>
  & PropsLocale<'start.points'>

const NO_ARCHIVE: readonly ArchiveRow[] = []

/**
 * Render the navigation rows and whichever panel one has opened.
 * @param props - the sidebar's column state, the archive reader, and the locale seat.
 * @returns the rows plus the open panel.
 */
export function SidebarSections({ wide, readArchive, openSession, t }: SidebarSectionsProps) {
  const [panel, setPanel] = useState<PanelId | undefined>(undefined)
  const [archive, setArchive] = useState<readonly ArchiveRow[]>(NO_ARCHIVE)

  useEffect(() => {
    if (panel !== 'archive') return
    setArchive(readArchive())
  }, [panel, readArchive])

  const close = useCallback(() => { setPanel(undefined) }, [])

  return (
    <>
      {SECTIONS.map((section) => {
        const label = t(`section.${section.id}` as 'section.archive')
        return (
          <button
            key={section.id}
            type="button"
            className={wide ? css['row'] : `${css['row']} ${css['rail']}`}
            title={label}
            onClick={() => { setPanel(section.id) }}
          >
            <span className={css['icon']} aria-hidden="true">
              <i className={section.icon}></i>
            </span>
            {wide ? <span className={css['label']}>{label}</span> : null}
          </button>
        )
      })}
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
