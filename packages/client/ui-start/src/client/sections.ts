/**
 * Navigation rows in the sidebar body.
 *
 * The rail answers one question — where is my work — so it carries navigation
 * and nothing else. Anything true of a single conversation (its tasks, its
 * token count, its reminders, its skill catalog) belongs to that conversation
 * and lives in the Session inspector View, where a Session is always selected
 * and every section always has its subject.
 *
 * @module @xlaunch/client-ui-start/sections
 */

/** Which panel a row opens. */
export type PanelId = 'archive'

/** One navigation row. */
export interface Section {
  /** Stable identity, used as the React key, the panel key, and the locale suffix. */
  readonly id: PanelId
  /** Remix icon class shown on the row. */
  readonly icon: string
}

/** Rows in display order. */
export const SECTIONS: readonly Section[] = [
  { id: 'archive', icon: 'ri-archive-line' },
]
