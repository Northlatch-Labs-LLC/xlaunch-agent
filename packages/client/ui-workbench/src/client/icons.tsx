/**
 * Strip icons, keyed by tool id. A tool this table does not know still gets a
 * button: the generic mark, never an empty square.
 *
 * @module @xlaunch/client-ui-workbench/icons
 */

import {
  IconCodeOutline16, IconFolderOpenOutline16, IconGlobeOutline14,
} from '@xlaunch/client-ui-primitives'

/** Shared stroke attributes of the icons drawn here. */
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** A window with a prompt: the terminal. */
function IconTerminal() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" {...STROKE}>
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
      <path d="M4.5 6.5 6.5 8l-2 1.5M8.5 10h3" />
    </svg>
  )
}

/** Two columns with a divider: a diff. */
function IconDiff() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" {...STROKE}>
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
      <path d="M8 2.75v10.5M4 6.5h2M5 5.5v2M10 9.5h2" />
    </svg>
  )
}

/** Four tiles: the fallback for a tool with no icon of its own. */
function IconGeneric() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" {...STROKE}>
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
    </svg>
  )
}

/**
 * Draw the strip icon for a tool.
 * @param props - `id` is the tool's `workbench.tool` entry id.
 * @returns the icon.
 */
export function ToolIcon({ id }: { id: string }) {
  switch (id) {
    case 'browser': return <IconGlobeOutline14 size={16} />
    case 'files': return <IconFolderOpenOutline16 size={16} />
    case 'editor': return <IconCodeOutline16 size={16} />
    case 'apps':
    case 'terminal': return <IconTerminal />
    case 'diff': return <IconDiff />
    default: return <IconGeneric />
  }
}
