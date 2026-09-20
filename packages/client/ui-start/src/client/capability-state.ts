/**
 * The two state machines every capability Settings page is built from.
 *
 * {@link RemoteReadingStore} holds one Host read. A read in flight and a read
 * that failed are states of their own: a page never shows an empty list where
 * it could not look. {@link SettingFieldStore} holds one field of a settings
 * section and writes it; the write is confirmed by reading the section back,
 * because only the Host decides whether a value is accepted.
 *
 * @module @xlaunch/client-ui-start/capability-state
 */

import type { HostObservable } from '@xlaunch/client-ui-slots'
import type { SettingsScope } from '@xlaunch/client-ui-settings/client'

/** One Host read. */
export type RemoteReading<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly value: T }

/** A Remote result, as every generated namespace returns it. */
type RemoteOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }

/**
 * Turn a Remote call into a reading.
 * @param call - the Remote call.
 * @returns `ready` with its value, or `failed` with the Host's code and message.
 */
export async function readRemote<T>(call: () => Promise<RemoteOutcome<T>>): Promise<RemoteReading<T>> {
  const result = await call()
  return result.ok
    ? { kind: 'ready', value: result.value }
    : { kind: 'failed', message: `${result.error.code}: ${result.error.message}` }
}

/** Holds one Host read and re-reads it on demand. */
export class RemoteReadingStore<T> {
  private readonly listeners = new Set<() => void>()
  private reading: RemoteReading<T> = { kind: 'loading' }
  private generation = 0

  /** @param read - the read; a rejection becomes a `failed` reading. */
  constructor(private readonly read: () => Promise<RemoteReading<T>>) {
    void this.reload()
  }

  /** The observable a slot registration injects. */
  readonly state: HostObservable<RemoteReading<T>> = {
    getSnapshot: () => this.reading,
    subscribe: (listener) => {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }

  /** Read again. The last good value stays on screen meanwhile; a newer read supersedes this one. */
  async reload(): Promise<void> {
    const generation = ++this.generation
    let next: RemoteReading<T>
    try {
      next = await this.read()
    } catch (error: unknown) {
      next = { kind: 'failed', message: String(error) }
    }
    if (generation !== this.generation) return
    this.reading = next
    for (const listener of [...this.listeners]) listener()
  }

  /** Drop every listener. */
  dispose(): void {
    this.listeners.clear()
    this.generation += 1
  }
}

/** What a page needs to know about one settings field before and after a write. */
export interface SettingFieldState {
  /** False while the Host does not serve the section. */
  readonly available: boolean
  readonly writable: boolean
  readonly saving: boolean
  /** True when the last write did not land as asked; cleared by the next write. */
  readonly rejected: boolean
}

/** Holds one field of one settings section and writes it. */
export class SettingFieldStore<Section extends object, Field extends keyof Section & string> {
  private readonly listeners = new Set<() => void>()
  private saving = false
  private rejected = false
  private snapshot: SettingFieldState
  private readonly offScope: () => void

  /**
   * @param scope - the bound settings scope.
   * @param field - the field this store owns.
   */
  constructor(private readonly scope: SettingsScope<Section>, private readonly field: Field) {
    this.snapshot = this.build()
    this.offScope = scope.subscribe(() => { this.publish() })
  }

  /** The observable a slot registration injects. */
  readonly state: HostObservable<SettingFieldState> = {
    getSnapshot: () => this.snapshot,
    subscribe: (listener) => {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }

  /**
   * The field as the user wrote it. The user layer is read rather than the
   * resolved section, so a write never turns the Host's defaults into stored
   * overrides.
   * @returns the stored value, or undefined when the user layer carries none.
   */
  stored(): Section[Field] | undefined {
    return (this.scope.getSnapshot().user as Partial<Section> | undefined)?.[this.field]
  }

  /**
   * Write the field.
   * @param next - the whole new value.
   * @param landed - judge, from the stored value after the write, whether it landed.
   * @returns whether it landed.
   */
  async write(next: Section[Field], landed: (stored: Section[Field] | undefined) => boolean): Promise<boolean> {
    if (this.saving) return false
    this.saving = true
    this.rejected = false
    this.publish()
    try {
      await this.scope.set(this.field, next)
    } finally {
      this.saving = false
      this.rejected = !landed(this.stored())
      this.publish()
    }
    return !this.rejected
  }

  /** Release the scope subscription. */
  dispose(): void {
    this.offScope()
    this.listeners.clear()
  }

  private build(): SettingFieldState {
    const scope = this.scope.getSnapshot()
    return {
      available: scope.status === 'ready',
      writable: scope.writable,
      saving: this.saving,
      rejected: this.rejected,
    }
  }

  private publish(): void {
    this.snapshot = this.build()
    for (const listener of [...this.listeners]) listener()
  }
}
