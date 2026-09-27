/**
 * Host owner of the `subagentProviders` Remote: which subagent providers this
 * deployment registered. A provider is what actually starts a child run
 * (in-process spawn, fork, ACP, the SDK), so the list is what decides whether
 * the agent can delegate at all.
 *
 * @module @xlaunch/api-capabilities-controller/subagent-providers
 */

import type { Context } from '@xlaunch/cordis'
// Type-only: pulls the subagent registry's Context merge (ctx.subagents).
import type {} from '@xlaunch/subagent'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type { SubagentProvidersValue } from './types.ts'

declare module '@xlaunch/typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** This deployment composes no subagent registry. */
    'subagent-providers/unavailable': Record<string, never>
  }
}

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the `subagentProviders` Remote namespace. */
    subagentProvidersController: SubagentProvidersController
  }
}

/** Host service backing the generated `ctx.remote.subagentProviders` namespace. */
export class SubagentProvidersController extends TypertRemoteService {
  static inject = ['typert']

  /** @param ctx - Host context; the subagent registry is resolved per call. */
  constructor(ctx: Context) {
    super(ctx, 'subagentProvidersController', { namespace: 'subagentProviders' })
  }

  /**
   * List the registered subagent providers.
   * @returns provider names in registration order.
   * @throws RemoteError `subagent-providers/unavailable` when no registry is composed, so an
   *   absent registry is never read as "no providers".
   */
  @Remote
  // The promise is the RPC contract; the body is synchronous, and the gateway's
  // try/catch around Reflect.apply catches this throw like a rejection.
  list(): Promise<SubagentProvidersValue> {
    const registry = this.ctx.get('subagents')
    if (registry === undefined) {
      throw new RemoteError('subagent-providers/unavailable', 'this deployment composes no subagent registry', {})
    }
    return Promise.resolve({ providers: registry.list() })
  }
}

export default SubagentProvidersController
