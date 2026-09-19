/**
 * Navigation rows in the sidebar body.
 *
 * The rail answers one question — where is my work — so it carries navigation
 * and the views that span conversations: every open task, every scheduled run,
 * every mounted plugin, the archive. Anything true of a single conversation
 * (its token count, its skill catalog) lives in the Session inspector View,
 * where a Session is always selected and every section has its subject.
 *
 * @module @xlaunch/client-ui-start/sections
 */

/** Which panel a row opens. */
export type PanelId = 'tasks' | 'automations' | 'plugins' | 'archive'

/** One navigation row. */
export interface Section {
  /** Stable identity, used as the React key, the panel key, and the locale suffix. */
  readonly id: PanelId
  /** Remix icon class shown on the row. */
  readonly icon: string
}

/** Rows in display order. */
export const SECTIONS: readonly Section[] = [
  { id: 'tasks', icon: 'ri-checkbox-multiple-line' },
  { id: 'automations', icon: 'ri-timer-flash-line' },
  { id: 'plugins', icon: 'ri-puzzle-line' },
  { id: 'archive', icon: 'ri-archive-line' },
]
