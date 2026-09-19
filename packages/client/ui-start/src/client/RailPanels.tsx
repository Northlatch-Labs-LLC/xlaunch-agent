/**
 * The Archive panel behind the sidebar's Archive row.
 *
 * The archive set is registry-global and lives on the Workspace snapshot, so
 * this answers with or without a Session open — which is why it stays in the
 * rail while the per-conversation panels moved into the Session inspector.
 *
 * @module @xlaunch/client-ui-start/RailPanels
 */

import { Modal } from '@xlaunch/client-ui-primitives'
import type { TranslateNS } from '@xlaunch/client-ui-slots'
import css from './RailPanels.module.css'

/** One archived Session as the rail lists it. */
export interface ArchiveRow {
  /** Session identity, used as the React key and the reopen argument. */
  readonly id: string
  /** Human-facing label, already resolved by the session list. */
  readonly title: string
}

/**
 * Render the Archive panel.
 * @param props - open state, close action, rows, reopen action, and the locale seat.
 * @returns the dialog, or null while closed.
 */
export function ArchivePanel({ open, onClose, rows, onOpenSession, t }: {
  open: boolean
  onClose: () => void
  rows: readonly ArchiveRow[]
  onOpenSession: (id: string) => void
  t: TranslateNS<'start.points'>
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('panel.archive.title')}
      closeLabel={t('panel.close')}
      description={t('panel.archive.intro')}
      contentClassName={css['content'] ?? ''}
    >
      {rows.length === 0
        ? <p className={css['note']}>{t('panel.archive.empty')}</p>
        : (
          <ul className={css['list']}>
            {rows.map(row => (
              <li key={row.id} className={css['item']}>
                <button
                  type="button"
                  className={css['rowButton']}
                  onClick={() => { onOpenSession(row.id); onClose() }}
                >
                  {row.title}
                </button>
              </li>
            ))}
          </ul>
        )}
    </Modal>
  )
}
