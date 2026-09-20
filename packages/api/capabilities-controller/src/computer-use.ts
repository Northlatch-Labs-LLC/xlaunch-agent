/**
 * Host owner of the `computerUse` Remote: where Computer Use stands on this
 * machine. Every field is asked of the engine, which asks the operating system;
 * nothing is assumed from the platform name.
 *
 * @module @xlaunch/api-capabilities-controller/computer-use
 */

import type { Context } from '@xlaunch/cordis'
// Type-only: pulls the engine's Context merge (ctx.computerUse).
import type {} from '@xlaunch/computer-use'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type { ComputerUseStatusValue } from './types.ts'

declare module '@xlaunch/typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** This deployment composes no Computer Use engine. */
    'computer-use/unavailable': Record<string, never>
  }
}

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the `computerUse` Remote namespace. */
    computerUseController: ComputerUseController
  }
}

/** Host service backing the generated `ctx.remote.computerUse` namespace. */
export class ComputerUseController extends TypertRemoteService {
  static inject = ['typert']

  /** @param ctx - Host context; the engine is resolved per call. */
  constructor(ctx: Context) {
    super(ctx, 'computerUseController', { namespace: 'computerUse' })
  }

  /**
   * Report platform support, the switches, whether the tool is registered, and
   * the operating system's consent answers.
   * @param signal - caller lifetime; cancels the consent probe.
   * @returns the status.
   * @throws RemoteError `computer-use/unavailable` when no engine is composed.
   */
  @Remote
  async status(signal: AbortSignal): Promise<ComputerUseStatusValue> {
    const engine = this.ctx.get('computerUse')
    if (engine === undefined) {
      throw new RemoteError('computer-use/unavailable', 'this deployment composes no Computer Use engine', {})
    }
    return engine.status(signal)
  }
}

export default ComputerUseController
