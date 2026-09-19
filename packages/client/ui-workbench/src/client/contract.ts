/**
 * The workbench's slot contract: the seat other plugins register tools into.
 *
 * @module @xlaunch/client-ui-workbench/contract
 */

import type { ObservableSnapshot } from '@xlaunch/client-store'

declare module '@xlaunch/client-ui-slots' {
  interface SlotMap {
    /**
     * Tools shown in the workbench, one at a time, in ascending order. A tool
     * registers with an `id` and a `label`; the strip draws its button from
     * those. Current-session-optional: a tool decides for itself what it shows
     * before any session exists.
     */
    'workbench.tool': { kind: 'list'; scope: 'session-maybe'; owner: WorkbenchToolOwnerProps }
  }
}

/** What the panel tells the tool it is showing. */
export interface WorkbenchToolOwnerProps {
  /** False while the panel is closed or covered; a tool pauses live work. */
  visible: boolean
}

/** One tool button on the strip, projected from a `workbench.tool` entry. */
export interface WorkbenchTool {
  /** Target `workbench.tool` entry id. */
  id: string
  /** Localized button label. */
  label: string
}

/** What the registration supplies to the panel. */
export interface WorkbenchPanelInjected {
  hooks: {
    workbenchTools: ObservableSnapshot<readonly WorkbenchTool[]>
    workbenchSelection: ObservableSnapshot<string | undefined>
  }
  /** Select a tool; the choice is shared with `ctx.workbench`. */
  select: (toolId: string) => void
  /** Report whether the frame is showing the panel, for chrome outside it. */
  reportVisible: (visible: boolean) => void
}
