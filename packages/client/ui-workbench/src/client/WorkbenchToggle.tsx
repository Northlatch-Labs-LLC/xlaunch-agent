/**
 * The header button that opens and closes the workbench.
 *
 * @module @xlaunch/client-ui-workbench/WorkbenchToggle
 */

import { IconPanelLeftOutline16, Tooltip } from '@xlaunch/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import css from './WorkbenchToggle.module.css'

/** What the registration supplies to the button. */
export interface WorkbenchToggleInjected {
  /** Toggle the workbench column. */
  toggle: () => void
}

/** Props composed for the header button. */
export type WorkbenchToggleProps =
  PropsRuntime<'conversation.session.header.utilities'>
  & InjectFace<WorkbenchToggleInjected>
  & PropsLocale<'workbench'>

/**
 * Render the toggle.
 * @param props - the toggle action and the locale seat.
 * @returns the button.
 */
export function WorkbenchToggle({ toggle, t }: WorkbenchToggleProps) {
  return (
    <Tooltip label={t('toggle')} side="bottom">
      <button type="button" className={css['button']} aria-label={t('toggle')} onClick={toggle}>
        {/* The left-panel glyph mirrored: the same drawing names the right column. */}
        <IconPanelLeftOutline16 className={css['icon'] ?? ''} size={16} />
      </button>
    </Tooltip>
  )
}
