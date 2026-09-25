/** Session-addressed, cold-readable skill catalog Remote. */

import type { Context } from '@xlaunch/cordis'
import type {} from '@xlaunch/agent-presets/types'
import type { SessionId } from '@xlaunch/session'
import { SessionQueryError } from '@xlaunch/session-query'
import { isUserInvocable } from '@xlaunch/skill'
import type { ScopeKey } from '@xlaunch/scope'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type { SkillCatalogRequest, SkillCatalogValue, SkillListRequest, SkillListValue } from './types.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the Session-addressed `skills` Remote namespace. */
    sessionSkillCatalog: SessionSkillCatalog
  }
}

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
    const registry = this.ctx.get('skills')
    if (registry === undefined) {
      throw new RemoteError(
        'gateway/internal',
        'skill registry is absent: the host composition does not mount @xlaunch/skill',
        {},
      )
    }
    // Local discovery is mounted per agent preset, so the global layer alone
    // can hold no folder provider at all. The default preset's standing scope
    // is the view a new Session gets, which is what a person managing skills
    // expects to see.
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
}

export default SessionSkillCatalog
