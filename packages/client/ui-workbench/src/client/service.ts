/**
 * WorkbenchController: the cross-plugin face behind `ctx.workbench`.
 *
 * Other plugins reach the panel through this, never through its component: a
 * click on a file in the transcript asks the workbench to show that file, and
 * the workbench decides which tool that means. The panel and its tools read
 * the two stores here; only this class writes them.
 *
 * @module @xlaunch/client-ui-workbench/service
 */

import { createSnapshotStore } from '@xlaunch/client-store'
import type { ObservableSnapshot } from '@xlaunch/client-store'

/** What a tool is asked to bring into view. */
export type WorkbenchFocus =
  | {
    readonly kind: 'file'
    /** Session the file belongs to; its workspace is where the path resolves. */
    readonly sessionId: string
    /** Path as the transcript gave it: workspace-relative, or absolute. */
    readonly path: string
    /** Distinguishes a repeat request for the same file from a stale one. */
    readonly request: number
  }

/** The outward workbench face, and exactly what a test fake must supply. */
export interface IWorkbench {
  /** The tool id the operator or a request last selected; undefined before any. */
  readonly selection: ObservableSnapshot<string | undefined>
  /** The latest focus request; undefined before any. */
  readonly focus: ObservableSnapshot<WorkbenchFocus | undefined>
  /** Whether the panel is on screen right now, as the frame last reported it. */
  readonly visible: ObservableSnapshot<boolean>
  /**
   * Select a tool without opening the panel.
   * @param toolId - identifier of the registered workbench tool.
   */
  select(toolId: string): void
  /**
   * Open the panel on one tool.
   * @param toolId - identifier of the registered workbench tool.
   */
  show(toolId: string): void
  /**
   * Open the panel on a file from a session's workspace.
   * @param sessionId - session owning the workspace file.
   * @param path - workspace-relative file path to inspect.
   */
  openFile(sessionId: string, path: string): void
}

/** Tool id the Files tool registers under; a file request selects it. */
export const FILES_TOOL_ID = 'files'

/** Cross-plugin workbench face (`ctx.workbench`). */
export class WorkbenchController implements IWorkbench {
  readonly selection = createSnapshotStore<string | undefined>(undefined)
  readonly focus = createSnapshotStore<WorkbenchFocus | undefined>(undefined)
  readonly visible = createSnapshotStore<boolean>(false)
  private requests = 0

  /** @param openPanel - opens the workbench column; supplied by the layout face. */
  constructor(private readonly openPanel: () => void) {}

  select(toolId: string): void {
    this.selection.set(toolId)
  }

  show(toolId: string): void {
    this.selection.set(toolId)
    this.openPanel()
  }

  openFile(sessionId: string, path: string): void {
    this.requests += 1
    this.focus.set({ kind: 'file', sessionId, path, request: this.requests })
    this.show(FILES_TOOL_ID)
  }
}
