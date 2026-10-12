/**
 * The live driver: drives one eval task through one real headless agent
 * session via `@xlaunch/sdk-client`'s `Xlaunch` run API — a runtime
 * subprocess booted from the `sdk` profile, the model pinned through the SDK
 * initialize handshake, and the workspace mounted as the session cwd.
 *
 * Credentials are never handled here: the child harness resolves them the way
 * every harness launch does (the gateway route's `apiKeyEnv` reference through
 * the credentials service, environment first), so the driver only controls
 * which environment the child inherits.
 *
 * @module @xlaunch/evals/driver-live
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Xlaunch } from '@xlaunch/sdk-client'
import type { Driver, DriverRun, TaskManifest } from './types.ts'

/**
 * Profile the live driver boots. `sdk` layers the SDK JSON-RPC application
 * over `xlaunch-base`, which mounts the editor, the persistent shell, and —
 * unlike the standalone `sdk-minimal` composition — the `credentials-local`
 * provider the gateway route's `XLAUNCH_API_KEY` reference resolves through.
 */
export const LIVE_DRIVER_PROFILE = 'sdk'

/** Provider route SDK-created agents use; the shipped profile registers exactly this id. */
export const LIVE_DRIVER_PROVIDER = 'xlaunch'

/** Default per-request bound for a live turn (a whole task, tools included). */
export const DEFAULT_LIVE_REQUEST_TIMEOUT_MS = 900_000

/**
 * The gateway route's credential reference the shipped base profile registers
 * (`apiKeyEnv`, `packages/bundle/base/cordis.patch.yml`); the driver's
 * preflight resolves the same reference the child will.
 */
export const LIVE_GATEWAY_KEY_ENV = 'XLAUNCH_API_KEY'

/**
 * Environment override that repoints the gateway route away from the
 * production endpoint (for example at `pnpm run mock:llm`); set, it means the
 * targeted endpoint owns authentication, not this driver.
 */
export const LIVE_GATEWAY_URL_ENV = 'XLAUNCH_GATEWAY_URL'

/**
 * Why no live run can carry a gateway credential, or `undefined` when one
 * resolves. The child resolves the route's key reference environment first,
 * then the `$XLAUNCH_HOME` credential store, then `.env` fallbacks — but this
 * driver boots a fresh temp home, so store and home `.env` are empty by
 * construction and only the environment can carry the key. Unresolved, the
 * gateway still sends the request — with no `authorization` header — and the
 * remote endpoint answers a misleading `401 Invalid API key` after a child
 * spawn and a model call. The driver refuses up front instead.
 * @param env - the environment the child will inherit.
 * @param options - the driver options the preflight consults: an explicit
 * `xlaunchHome` is operator-provisioned, so its store may hold the key.
 * @returns the driver failure message, or `undefined` when a credential resolves.
 */
export function liveCredentialFailure(
  env: NodeJS.ProcessEnv,
  options: { readonly xlaunchHome?: string } = {},
): string | undefined {
  if ((env[LIVE_GATEWAY_KEY_ENV] ?? '').trim() !== '') return undefined
  if (options.xlaunchHome !== undefined) return undefined
  if ((env[LIVE_GATEWAY_URL_ENV] ?? '').trim() !== '') return undefined
  return `no resolvable gateway credential: ${LIVE_GATEWAY_KEY_ENV} is unset and this driver's fresh temp XLAUNCH_HOME`
    + ` holds no credential store or .env; set ${LIVE_GATEWAY_KEY_ENV}, or point ${LIVE_GATEWAY_URL_ENV}`
    + ' at a local gateway (pnpm run mock:llm), or pass a provisioned xlaunchHome'
}

/** Options for one live driver. */
export interface LiveDriverOptions {
  /** Model id pinned for every session; resolved per category from the evidence catalog (`catalog.ts`). */
  readonly model: string
  /** Provider route; defaults to {@link LIVE_DRIVER_PROVIDER}. */
  readonly provider?: string
  /** Profile the runtime boots; defaults to {@link LIVE_DRIVER_PROFILE}. */
  readonly profile?: string
  /**
   * Complete child environment; omitted inherits this process's environment
   * at spawn, which is how credentials resolve the same way the harness does
   * (`XLAUNCH_API_KEY` override, then the credential store, then `.env`).
   */
  readonly env?: NodeJS.ProcessEnv
  /** Harness home for the child; omitted gets a fresh temp home per run so profile initialization stays hermetic. */
  readonly xlaunchHome?: string
  /** Bound on the initialize handshake (ms); the SDK default is 10_000. */
  readonly initializeTimeoutMs?: number
  /** Per-request bound for the whole task turn (ms); defaults to {@link DEFAULT_LIVE_REQUEST_TIMEOUT_MS}. */
  readonly requestTimeoutMs?: number
}

/** Read the highest step number the run's `step/start` events reported. */
function maxStep(events: readonly { type: string; data: unknown }[]): number {
  let highest = 0
  for (const event of events) {
    if (event.type !== 'step/start') continue
    const step = (event.data as { step?: unknown } | null)?.step
    if (typeof step === 'number' && Number.isSafeInteger(step) && step > highest) highest = step
  }
  return highest
}

/** The one turn-end reason a live run may end with and still be scored. */
const LIVE_TURN_COMPLETE = 'completed'

/**
 * Why a finished live turn cannot be scored, or `undefined` when it can.
 *
 * The runtime reports a failed model call as a `turn/end` event with an
 * `error` reason and goes idle — from the SDK's point of view the turn
 * resolved fine. A run whose turn did not end `completed` has not genuinely
 * attempted the task (auth failure, cancellation, blocked tools, token
 * ceiling), so the checks must not decide it: this is the same
 * fail-loud class as a budget overrun, never a silent check failure
 * against a pristine workspace.
 * @param events - the session activity's events in wire order.
 * @returns the driver failure message, or `undefined` for a completed turn.
 */
export function liveTurnFailure(events: readonly { type: string; data: unknown }[]): string | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'turn/end') continue
    const data = event.data as { reason?: { kind?: unknown; error?: { message?: unknown } } | null } | undefined
    const kind = typeof data?.reason?.kind === 'string' ? data.reason.kind : 'unknown'
    if (kind === LIVE_TURN_COMPLETE) return undefined
    const message = data?.reason?.error !== undefined && typeof data.reason.error.message === 'string'
      ? data.reason.error.message
      : undefined
    return `live turn ended with reason ${JSON.stringify(kind)}${message === undefined ? '' : `: ${message}`}`
  }
  return 'live turn never ended: no turn/end event in the session activity'
}

/** Live driver running each task as one real agent session. */
export class LiveDriver implements Driver {
  readonly mode = 'live' as const

  readonly #options: LiveDriverOptions

  /**
   * @param options - model route, profile, environment, and timeout options.
   */
  constructor(options: LiveDriverOptions) {
    this.#options = options
  }

  /**
   * Run the task prompt in a fresh session whose cwd is the workspace, then
   * report the observed step usage. A run with no resolvable gateway
   * credential fails up front (`ok: false`), before any child spawns. A run
   * that exceeds
   * `constraints.maxSteps`, or whose turn ended for any reason other than
   * `completed` (failed model call, cancellation, blocked tools), fails the
   * driver (`ok: false`) — the checks are not consulted for a run that never
   * genuinely attempted the task.
   * @param task - the task to drive.
   * @param workspace - absolute workspace root already holding the fixtures.
   * @returns the run outcome and final assistant text.
   */
  async run(task: TaskManifest, workspace: string): Promise<DriverRun> {
    const credentialFailure = liveCredentialFailure(this.#options.env ?? process.env, this.#options)
    if (credentialFailure !== undefined) {
      return { ok: false, error: credentialFailure, stepsUsed: 0 }
    }
    const home = this.#options.xlaunchHome ?? await mkdtemp(join(tmpdir(), 'xlaunch-evals-home-'))
    const ownsHome = this.#options.xlaunchHome === undefined
    try {
      await using harness = new Xlaunch({
        profile: this.#options.profile ?? LIVE_DRIVER_PROFILE,
        cwd: workspace,
        processCwd: workspace,
        xlaunchHome: home,
        provider: this.#options.provider ?? LIVE_DRIVER_PROVIDER,
        model: this.#options.model,
        requestTimeoutMs: this.#options.requestTimeoutMs ?? DEFAULT_LIVE_REQUEST_TIMEOUT_MS,
        ...this.#options.env === undefined ? {} : { env: this.#options.env },
        ...this.#options.initializeTimeoutMs === undefined ? {} : { initializeTimeoutMs: this.#options.initializeTimeoutMs },
      })
      const result = await harness.run(task.prompt)
      const stepsUsed = maxStep(result.events)
      const turnFailure = liveTurnFailure(result.events)
      if (turnFailure !== undefined) {
        return { ok: false, error: turnFailure, stepsUsed, finalResponse: result.finalResponse }
      }
      if (stepsUsed > task.constraints.maxSteps) {
        return {
          ok: false,
          error: `live run used ${String(stepsUsed)} steps but constraints.maxSteps is ${String(task.constraints.maxSteps)}`,
          stepsUsed,
          finalResponse: result.finalResponse,
        }
      }
      return { ok: true, stepsUsed, finalResponse: result.finalResponse }
    } catch (error: unknown) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        stepsUsed: 0,
      }
    } finally {
      if (ownsHome) await rm(home, { recursive: true, force: true })
    }
  }
}
