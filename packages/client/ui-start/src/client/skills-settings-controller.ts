/**
 * State behind the Skills settings section: the skill catalog of one chosen
 * project, and the user's extra skill folders.
 *
 * The catalog is a Host read; while it has not answered, or when it failed,
 * the state says exactly that and never offers an empty list in its place. The
 * folders are the `skills` settings section; a write is confirmed by reading
 * the section back, because only the Host decides whether a folder is accepted.
 *
 * @module @xlaunch/client-ui-start/skills-settings-controller
 */

import type { HostObservable } from '@xlaunch/client-ui-slots'
import type { SettingsScope } from '@xlaunch/client-ui-settings/client'

/**
 * Namespace of the skill registry's settings. Spelled here rather than
 * imported: a client package must not depend on a Host package, and the
 * registry that owns it spells the same value.
 */
export const SKILLS_NS = 'skills'

/** The `skills` section as the Host serves it. */
export interface SkillsSettings {
  /** Absolute paths of extra skill folders. */
  userSkillDirs?: string[]
  /** Names of skills the person turned off. */
  disabled?: string[]
  /** Whether the shared agents home (`~/.agents/skills`) is scanned too. */
  scanAgentsHome?: boolean
}

/** One skill as the section lists it. */
export interface CatalogSkill {
  readonly name: string
  readonly description: string
  readonly modelInvocable: boolean
  readonly userInvocable: boolean
  readonly source: string
  readonly provider: string
  readonly directory?: string
  /** True when the person turned it off; it then reaches no agent and no menu. */
  readonly disabled: boolean
}

/** The catalog read for the chosen project. */
export type CatalogState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly skills: readonly CatalogSkill[]; readonly complete: boolean }

/** A project the catalog can be read for. */
export interface SkillsProject {
  readonly path: string
  readonly title: string
}

/** What the section renders. */
export interface SkillsSettingsState {
  readonly projects: readonly SkillsProject[]
  /** Path of the chosen project; undefined reads the folders that apply everywhere. */
  readonly project: string | undefined
  readonly catalog: CatalogState
  readonly folders: {
    /** False while the Host does not serve the `skills` section. */
    readonly available: boolean
    readonly writable: boolean
    readonly dirs: readonly string[]
    readonly saving: boolean
    /** The folder the last write asked for and the Host did not keep. */
    readonly rejected: string | undefined
    /** Whether the shared agents home is read too. */
    readonly scanAgentsHome: boolean
  }
  readonly removal: {
    /** The skill being deleted right now. */
    readonly pending: string | undefined
    /** Why the last deletion was refused, in the Host's words. */
    readonly failed: string | undefined
  }
}

/** What the controller needs from the client context. */
export interface SkillsSettingsSources {
  readonly scope: SettingsScope<SkillsSettings>
  readonly readProjects: () => readonly SkillsProject[]
  readonly subscribeProjects: (listener: () => void) => () => void
  readonly readCatalog: (cwd: string | undefined) => Promise<CatalogState>
  /** Delete one skill of the person's own; resolves the Host's refusal, or undefined when it went. */
  readonly removeSkill: (name: string, cwd: string | undefined) => Promise<string | undefined>
}

/** Owns the Skills section's state and its two write actions. */
export class SkillsSettingsController {
  private readonly listeners = new Set<() => void>()
  private project: string | undefined
  private catalog: CatalogState = { kind: 'loading' }
  private saving = false
  private rejected: string | undefined
  private removing: string | undefined
  private removeFailed: string | undefined
  private generation = 0
  private snapshot: SkillsSettingsState
  private readonly disposers: Array<() => void>

  /** @param sources - the settings scope, the project list, and the catalog read. */
  constructor(private readonly sources: SkillsSettingsSources) {
    this.snapshot = this.build()
    this.disposers = [
      sources.scope.subscribe(() => {
        // The catalog depends on the folders, so an accepted change re-reads it.
        this.publish()
        void this.reload()
      }),
      sources.subscribeProjects(() => { this.publish() }),
    ]
    void this.reload()
  }

  /** The observable the section's registration injects. */
  readonly state: HostObservable<SkillsSettingsState> = {
    getSnapshot: () => this.snapshot,
    subscribe: (listener) => {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
  }

  /**
   * Choose the project whose skills are listed.
   * @param path - a project path, or undefined for the folders that apply everywhere.
   */
  selectProject(path: string | undefined): void {
    if (this.project === path) return
    this.project = path
    void this.reload()
  }

  /** Read the catalog again; a newer read supersedes this one. */
  async reload(): Promise<void> {
    const generation = ++this.generation
    this.catalog = { kind: 'loading' }
    this.publish()
    let next: CatalogState
    try {
      next = await this.sources.readCatalog(this.project)
    } catch (error: unknown) {
      next = { kind: 'failed', message: String(error) }
    }
    if (generation !== this.generation) return
    this.catalog = next
    this.publish()
  }

  /**
   * Add one folder to the user's list.
   * @param dir - the folder as typed; surrounding whitespace is dropped.
   */
  async addFolder(dir: string): Promise<void> {
    const trimmed = dir.trim()
    if (trimmed === '' || this.dirs().includes(trimmed)) return
    await this.write([...this.dirs(), trimmed], trimmed)
  }

  /**
   * Remove one folder from the user's list.
   * @param dir - the exact listed path.
   */
  async removeFolder(dir: string): Promise<void> {
    await this.write(this.dirs().filter(existing => existing !== dir), undefined)
  }

  /**
   * Turn one skill off or back on for every agent and every menu.
   * @param name - the skill's name.
   * @param off - true to hide it from agents and menus.
   */
  async setDisabled(name: string, off: boolean): Promise<void> {
    const current = this.sources.scope.getSnapshot().value?.disabled ?? []
    const next = off ? [...new Set([...current, name])] : current.filter(existing => existing !== name)
    if (next.length === current.length && next.every((n, i) => n === current[i])) return
    await this.writeField('disabled', next)
  }

  /**
   * Read, or stop reading, the shared agents home other tools write into.
   * @param on - whether that folder joins the scan.
   */
  async setScanAgentsHome(on: boolean): Promise<void> {
    if ((this.sources.scope.getSnapshot().value?.scanAgentsHome ?? false) === on) return
    await this.writeField('scanAgentsHome', on)
  }

  /**
   * Delete one skill's files. The Host decides whether the skill is the person's to delete.
   * @param name - the skill's name.
   */
  async removeSkill(name: string): Promise<void> {
    if (this.removing !== undefined) return
    this.removing = name
    this.removeFailed = undefined
    this.publish()
    try {
      this.removeFailed = await this.sources.removeSkill(name, this.project)
    } finally {
      this.removing = undefined
      this.publish()
      void this.reload()
    }
  }

  /** Release the scope and project subscriptions. */
  dispose(): void {
    for (const dispose of this.disposers) dispose()
    this.listeners.clear()
  }

  private dirs(): readonly string[] {
    return this.sources.scope.getSnapshot().value?.userSkillDirs ?? []
  }

  private async writeField(key: 'disabled' | 'scanAgentsHome', value: string[] | boolean): Promise<void> {
    if (this.saving) return
    this.saving = true
    this.publish()
    try {
      await this.sources.scope.set(key, value)
    } finally {
      this.saving = false
      this.publish()
    }
  }

  private async write(next: readonly string[], added: string | undefined): Promise<void> {
    if (this.saving) return
    this.saving = true
    this.rejected = undefined
    this.publish()
    try {
      await this.sources.scope.set('userSkillDirs', [...next])
    } finally {
      this.saving = false
      // The Host is the only judge of a folder; what it kept is what stands.
      this.rejected = added !== undefined && !this.dirs().includes(added) ? added : undefined
      this.publish()
    }
  }

  private build(): SkillsSettingsState {
    const scope = this.sources.scope.getSnapshot()
    return {
      projects: this.sources.readProjects(),
      project: this.project,
      catalog: this.catalog,
      folders: {
        available: scope.status === 'ready',
        writable: scope.writable,
        dirs: this.dirs(),
        saving: this.saving,
        rejected: this.rejected,
        scanAgentsHome: scope.value?.scanAgentsHome ?? false,
      },
      removal: { pending: this.removing, failed: this.removeFailed },
    }
  }

  private publish(): void {
    this.snapshot = this.build()
    for (const listener of [...this.listeners]) listener()
  }
}
