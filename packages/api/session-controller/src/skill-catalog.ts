/** Session-addressed, cold-readable skill catalog Remote. */

import { rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Context } from '@xlaunch/cordis'
import type {} from '@xlaunch/agent-presets/types'
import type { SessionId } from '@xlaunch/session'
import { SessionQueryError } from '@xlaunch/session-query'
import { isUserInvocable } from '@xlaunch/skill'
import type { ScopeKey } from '@xlaunch/scope'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type {
  SkillCatalogRequest, SkillCatalogValue, SkillListRequest, SkillListValue, SkillRemoveRequest, SkillRemoveValue,
} from './types.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the Session-addressed `skills` Remote namespace. */
    sessionSkillCatalog: SessionSkillCatalog
  }
}

declare module '@xlaunch/typert-protocol' {
  /** Skill-removal refusals the Settings page can branch on. */
  interface RemoteErrorDetailsMap {
    /** No skill of that name is in the catalog for that project. */
    'skills/not-found': { readonly name: string }
    /** The skill lives outside the person's own folders: a project, a plugin, the bundle. */
    'skills/not-removable': { readonly name: string; readonly source: string }
  }
}

/**
 * Sources whose files the person owns. A project's skills belong to the
 * repository, a plugin's to its package, the bundle's to the product; deleting
 * any of those from Settings would be deleting someone else's files.
 */
const REMOVABLE_SOURCES: ReadonlySet<string> = new Set(['user-xlaunch', 'user-agents', 'custom'])

/** Host service backing `ctx.remote.skills` without activating a cold Agent. */
export class SessionSkillCatalog extends TypertRemoteService {
  static inject = ['agents', 'sessionQuery', 'typert']

  /** @param ctx - Host context carrying Session reads and optional skill/preset services. */
  constructor(ctx: Context) {
    super(ctx, 'sessionSkillCatalog', { namespace: 'skills' })
  }

  /**
   * List the user-invocable skills visible to one Session composition.
   * @param request - Session identity whose cwd and preset select the catalog view.
   * @param signal - caller lifetime carried by the Remote transport; admitted catalog reads retain their existing completion semantics.
   * @returns user-invocable skill metadata without loading skill bodies.
   * @throws RemoteError when the Session cannot be inspected or no registry can serve it.
   */
  @Remote
  async list(request: SkillListRequest, signal: AbortSignal): Promise<SkillListValue> {
    void signal
    const { sessionId } = request
    let cwd: string | undefined
    let agentPreset: string | undefined
    try {
      using observation = await this.ctx.sessionQuery.observeSession(sessionId)
      if (observation.projections === undefined) {
        throw new Error('skill catalog requires a projected Session observation')
      }
      cwd = observation.header.cwd
      agentPreset = observation.projections.values.agentPreset ?? undefined
    } catch (error: unknown) {
      if (error instanceof SessionQueryError
        && error.code === 'SESSION_QUERY_SESSION_NOT_FOUND') {
        throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId })
      }
      throw new RemoteError(
        'gateway/internal',
        `session "${sessionId}" could not be inspected: ${String(error)}`,
        {},
      )
    }
    if (cwd === undefined) {
      throw new RemoteError('gateway/internal', `session "${sessionId}" has no project cwd`, {})
    }

    const live = this.ctx.agents.get(sessionId)
    const presets = this.ctx.get('agentPresets')
    const scoped = live === undefined ? undefined : presets?.serviceFor(live, 'skills')
    const skillRegistry = scoped ?? this.ctx.get('skills')
    if (skillRegistry === undefined) {
      throw new RemoteError(
        'gateway/internal',
        'skill registry is absent: neither this session\'s agent preset nor the host composition mounts @xlaunch/skill',
        {},
      )
    }

    const scope = await this.scopeFor(sessionId, agentPreset)
    try {
      const skills = (await skillRegistry.list({ cwd, scope })).filter(isUserInvocable)
      return {
        skills: skills.map(skill => ({
          name: skill.name,
          description: skill.description,
          ...skill.whenToUse === undefined ? {} : { whenToUse: skill.whenToUse },
          modelInvocable: skill.invocation.modelInvocable,
        })),
      }
    } catch (error: unknown) {
      throw new RemoteError('gateway/internal', `skill listing failed: ${String(error)}`, {})
    }
  }

  /**
   * Delete one skill's files, when they sit in a folder the person owns: the
   * harness's own user root, the shared agents home, or a folder they added.
   * Anything else is refused by name, with the source that owns it. The
   * filesystem watcher drops the catalog once the files are gone.
   * @param request - the skill's name and the project folder it was listed for.
   * @param signal - caller lifetime; aborts the catalog read.
   * @returns the file or folder that was deleted.
   * @throws RemoteError when the skill is unknown, not the person's, or the delete fails.
   */
  @Remote
  async uninstall(request: SkillRemoveRequest, signal: AbortSignal): Promise<SkillRemoveValue> {
    const { registry, scope } = await this.managementView()
    const skill = await registry.get(request.name, { cwd: request.cwd, scope, signal })
    if (skill === undefined) {
      throw new RemoteError('skills/not-found', `no skill named "${request.name}" is in the catalog`, { name: request.name })
    }
    if (!REMOVABLE_SOURCES.has(skill.source) || skill.path === undefined || skill.resourceBase?.kind !== 'directory') {
      throw new RemoteError(
        'skills/not-removable',
        `"${request.name}" comes from ${skill.source} and is not in one of your own folders; hide it instead`,
        { name: request.name, source: skill.source },
      )
    }
    // A bundle is `<directory>/SKILL.md`, so the folder goes; a flat skill is a
    // single `<name>.md` file directly under its root, so only the file goes.
    const directory = skill.resourceBase.path
    const target = dirname(skill.path) === directory && skill.path.endsWith('SKILL.md') ? directory : skill.path
    try {
      await rm(target, { recursive: target === directory, force: false })
    } catch (error: unknown) {
      throw new RemoteError('gateway/internal', `could not remove ${target}: ${String(error)}`, {})
    }
    return { removed: target }
  }

  /**
   * Read the whole catalog for one project folder as a new Session on the
   * default agent preset would see it: every skill, whoever may invoke it,
   * with the source and folder it came from. This is the management view, so
   * it needs no Session.
   * @param request - optional project folder selecting the project skill roots.
   * @param signal - caller lifetime; aborts discovery.
   * @returns every visible skill and whether discovery finished.
   * @throws RemoteError when no registry is mounted or discovery fails.
   */
  @Remote
  async catalog(request: SkillCatalogRequest, signal: AbortSignal): Promise<SkillCatalogValue> {
    const { registry, scope } = await this.managementView()
    try {
      const snapshot = await registry.snapshot({ cwd: request.cwd, scope, signal })
      return {
        complete: snapshot.complete,
        skills: snapshot.skills.map(skill => ({
          name: skill.name,
          description: skill.description,
          ...skill.whenToUse === undefined ? {} : { whenToUse: skill.whenToUse },
          modelInvocable: skill.invocation.modelInvocable,
          userInvocable: skill.invocation.userInvocable,
          source: skill.source,
          provider: skill.provider,
          ...skill.resourceBase?.kind === 'directory' ? { directory: skill.resourceBase.path } : {},
          disabled: skill.disabled === true,
        })),
      }
    } catch (error: unknown) {
      throw new RemoteError('gateway/internal', `skill catalog read failed: ${String(error)}`, {})
    }
  }

  /** Resolve a live or standing preset scope without creating an Agent. */
  private async scopeFor(
    sessionId: SessionId,
    agentPreset: string | undefined,
  ): Promise<ScopeKey | undefined> {
    const live = this.ctx.agents.get(sessionId)
    if (live !== undefined) return live
    const presets = this.ctx.get('agentPresets')
    if (presets === undefined) return undefined
    try {
      return await presets.standingKeyFor(agentPreset)
    } catch {
      // An unknown or unusable recorded preset falls back to the global registry.
      return undefined
    }
  }

  /**
   * The registry and scope a management surface reads: the host registry, seen
   * from the default agent preset's standing scope. Local discovery is mounted
   * per preset, so the global layer alone can hold no folder provider at all,
   * and the default preset's view is what a new Session gets.
   * @returns the registry and the scope to read it with.
   * @throws RemoteError when no registry is mounted or the default preset cannot be resolved.
   */
  private async managementView(): Promise<{ registry: Context['skills']; scope: ScopeKey | undefined }> {
    const registry = this.ctx.get('skills')
    if (registry === undefined) {
      throw new RemoteError(
        'gateway/internal',
        'skill registry is absent: the host composition does not mount @xlaunch/skill',
        {},
      )
    }
    let scope: ScopeKey | undefined
    const presets = this.ctx.get('agentPresets')
    if (presets !== undefined) {
      try {
        scope = await presets.standingKeyFor(undefined)
      } catch (error: unknown) {
        throw new RemoteError(
          'gateway/internal',
          `the default agent preset could not be resolved for the skill catalog: ${String(error)}`,
          {},
        )
      }
    }
    return { registry, scope }
  }

}

export default SessionSkillCatalog
