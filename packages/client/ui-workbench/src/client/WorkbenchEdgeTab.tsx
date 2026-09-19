/**
 * The edge tab: a slim handle on the frame's right border that opens the
 * workbench. It shows only while the panel is closed, so it never sits on top
 * of the panel, and it lives on the border rather than in a header so the
 * start screen — which has no header — can reach the panel too.
 *
 * @module @xlaunch/client-ui-workbench/WorkbenchEdgeTab
 */

import type { ObservableSnapshot } from '@xlaunch/client-store'
import { IconChevronLeftOutline14, Tooltip } from '@xlaunch/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import css from './WorkbenchEdgeTab.module.css'

/** What the registration supplies to the tab. */
export interface WorkbenchEdgeTabInjected {
  hooks: { workbenchVisible: ObservableSnapshot<boolean> }
  /** Open the workbench column. */
  open: () => void
}

/** Props composed for the overlay entry. */
export type WorkbenchEdgeTabProps =
  PropsRuntime<'shell.overlay'>
  & InjectFace<WorkbenchEdgeTabInjected>
  & PropsLocale<'workbench'>

/**
 * Render the edge tab.
 * @param props - panel visibility, the open action and the locale seat.
 * @returns the tab, or nothing while the panel is on screen.
 */
export function WorkbenchEdgeTab({ useWorkbenchVisible, open, t }: WorkbenchEdgeTabProps) {
  const visible = useWorkbenchVisible(value => value)
  if (visible) return null
  return (
    <Tooltip label={t('toggle')} side="top">
      <button type="button" className={css['tab']} aria-label={t('toggle')} onClick={open}>
        <IconChevronLeftOutline14 size={12} />
      </button>
    </Tooltip>
  )
}
