/**
 * State behind the Memory settings section: the instruction files of a chosen
 * project, and one file open in the editor.
 *
 * Every value on screen is a Host read. The editor never starts from text it
 * did not read: a file that does not exist yet opens empty and says so, a file
 * that could not be read does not open at all.
 *
 * @module @xlaunch/client-ui-start/memory-controller
 */

import type { HostObservable } from '@xlaunch/client-ui-slots'
import type { MemoryFileValue, MemoryFilesValue } from '@xlaunch/api-capabilities-controller/types'
import type { RemoteReading } from './capability-state.ts'

/** A project whose instruction files can be listed. */
export interface MemoryProject {
  readonly workspaceId: string
  readonly title: string
}

/** The file open in the editor. */
export interface MemoryEditor {
  readonly file: MemoryFileValue
  /** The text as last read from or written to the Host. */
  readonly saved: string
  /** The text in the editor. */
  readonly draft: string
  readonly saving: boolean
  /** Why the last save failed; undefined when it landed or none was tried. */
  readonly saveError: string | undefined
}

/** What the section renders. */
export interface MemoryState {
  readonly projects: readonly MemoryProject[]
  /** The chosen project; undefined lists the user-global file alone. */
  readonly workspaceId: string | undefined
  readonly files: RemoteReading<MemoryFilesValue>
  /** `closed`, a read in flight, a read that failed, or the open editor. */
  readonly editor:
    | { readonly kind: 'closed' }
    | { readonly kind: 'opening'; readonly path: string }
    | { readonly kind: 'failed'; readonly path: string; readonly message: string }
    | { readonly kind: 'open'; readonly value: MemoryEditor }
}

/** What the controller needs from the client context. */
export interface MemorySources {
  readonly readProjects: () => readonly MemoryProject[]
  readonly subscribeProjects: (listener: () => void) => () => void
  readonly readFiles: (workspaceId: string | undefined) => Promise<RemoteReading<MemoryFilesValue>>
  readonly readFile: (workspaceId: string | undefined, path: string) => Promise<RemoteReading<string>>
  readonly writeFile: (
    workspaceId: string | undefined, path: string, content: string,
  ) => Promise<RemoteReading<MemoryFileValue>>
}

/** Owns the Memory section's state and actions. */
export class MemorySettingsController {
  private readonly listeners = new Set<() => void>()
  private workspaceId: string | undefined
  private files: RemoteReading<MemoryFilesValue> = { kind: 'loading' }
  private editor: MemoryState['editor'] = { kind: 'closed' }
  private generation = 0

  /**
   * The editor state as it stands now. A method read rather than a field read:
   * user events can reassign the field while a remote read or write is on the
   * wire, and a call re-reads it instead of inheriting the caller's narrowing.
   */
  private editorNow(): MemoryState['editor'] {
    return this.editor
  }
  private snapshot: MemoryState
  private readonly offProjects: () => void

  /** @param sources - the project list and the three Host calls. */
  constructor(private readonly sources: MemorySources) {
    this.snapshot = this.build()
    this.offProjects = sources.subscribeProjects(() => { this.publish() })
    void this.reload()
  }

  /** The observable the section's registration injects. */
  readonly state: HostObservable<MemoryState> = {
    getSnapshot: () => this.snapshot,
    subscribe: (listener) => {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }

  /**
   * Choose the project whose files are listed. The editor closes: its file
   * belongs to the project it was opened under.
   * @param workspaceId - a workspace, or undefined for the user-global file alone.
   */
  selectProject(workspaceId: string | undefined): void {
    if (this.workspaceId === workspaceId) return
    this.workspaceId = workspaceId
    this.editor = { kind: 'closed' }
    void this.reload()
  }

  /** List the files again; a newer read supersedes this one. */
  async reload(): Promise<void> {
    const generation = ++this.generation
    this.files = { kind: 'loading' }
    this.publish()
    let next: RemoteReading<MemoryFilesValue>
    try {
      next = await this.sources.readFiles(this.workspaceId)
    } catch (error: unknown) {
      next = { kind: 'failed', message: String(error) }
    }
    if (generation !== this.generation) return
    this.files = next
    this.publish()
  }

  /**
   * Open one listed file in the editor.
   * @param file - a file from the current listing.
   */
  async open(file: MemoryFileValue): Promise<void> {
    if (!file.exists) {
      this.editor = { kind: 'open', value: { file, saved: '', draft: '', saving: false, saveError: undefined } }
      this.publish()
      return
    }
    this.editor = { kind: 'opening', path: file.path }
    this.publish()
    let read: RemoteReading<string>
    try {
      read = await this.sources.readFile(this.workspaceId, file.path)
    } catch (error: unknown) {
      read = { kind: 'failed', message: String(error) }
    }
    // A user event can reassign this.editor while the read is on the wire; the
    // guard re-reads the state rather than trusting the pre-await narrowing.
    const now = this.editorNow()
    if (now.kind !== 'opening' || now.path !== file.path) return
    this.editor = read.kind === 'ready'
      ? { kind: 'open', value: { file, saved: read.value, draft: read.value, saving: false, saveError: undefined } }
      : { kind: 'failed', path: file.path, message: read.kind === 'failed' ? read.message : 'the read did not finish' }
    this.publish()
  }

  /**
   * Replace the editor's text.
   * @param draft - the new text.
   */
  edit(draft: string): void {
    if (this.editor.kind !== 'open') return
    this.editor = { kind: 'open', value: { ...this.editor.value, draft, saveError: undefined } }
    this.publish()
  }

  /** Write the editor's text to the Host, then list the files again. */
  async save(): Promise<void> {
    if (this.editor.kind !== 'open' || this.editor.value.saving) return
    const editing = this.editor.value
    this.editor = { kind: 'open', value: { ...editing, saving: true, saveError: undefined } }
    this.publish()
    let written: RemoteReading<MemoryFileValue>
    try {
      written = await this.sources.writeFile(this.workspaceId, editing.file.path, editing.draft)
    } catch (error: unknown) {
      written = { kind: 'failed', message: String(error) }
    }
    // A user event can reassign this.editor while the write is on the wire; the
    // guard re-reads the state rather than trusting the pre-await narrowing.
    const now = this.editorNow()
    if (now.kind !== 'open' || now.value.file.path !== editing.file.path) return
    // Text typed while the write was crossing the wire stays in the draft.
    const current = this.editor.value
    this.editor = written.kind === 'ready'
      ? { kind: 'open', value: { ...current, file: written.value, saved: editing.draft, saving: false, saveError: undefined } }
      : {
        kind: 'open',
        value: {
          ...current,
          saving: false,
          saveError: written.kind === 'failed' ? written.message : 'the write did not finish',
        },
      }
    this.publish()
    if (written.kind === 'ready') void this.reload()
  }

  /** Close the editor, dropping any unsaved text. */
  close(): void {
    this.editor = { kind: 'closed' }
    this.publish()
  }

  /** Release the project subscription. */
  dispose(): void {
    this.offProjects()
    this.listeners.clear()
    this.generation += 1
  }

  private build(): MemoryState {
    return {
      projects: this.sources.readProjects(),
      workspaceId: this.workspaceId,
      files: this.files,
      editor: this.editor,
    }
  }

  private publish(): void {
    this.snapshot = this.build()
    for (const listener of [...this.listeners]) listener()
  }
}
