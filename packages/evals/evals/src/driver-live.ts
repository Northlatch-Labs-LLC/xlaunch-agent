/**
 * The live driver: drives one eval task through one real headless agent
 * session via `@xlaunch/sdk-client`'s `Xlaunch` run API — a runtime
 * subprocess booted from the `sdk` profile, the model pinned through the SDK
 * initialize handshake, and the workspace mounted as the session cwd.
 *
 * Credentials are never read here: the child harness resolves them the way
 * every harness launch does (the gateway route's `apiKeyEnv` reference through
 * the credentials service, environment first), so the driver only controls
 * which environment the child inherits. The driver's fresh temp home would
 * otherwise sever the default home's store and `.env` resolution layers, so
 * the driver seeds byte copies of those files into the temp home before the
 * child boots — the key material itself is never opened by this module.
 *
 * Capacity refusals are the one non-`completed` turn the driver retries: when
 * the gateway declares a retry window ("has no capacity until <time>"), an
 * unattended run honors it on a fresh session, bounded — every other
 * non-`completed` turn fails the run loud.
 *
 * @module @xlaunch/evals/driver-live
 */

import { chmod, copyFile, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveXlaunchHome } from '@xlaunch/home-paths'
import { Xlaunch } from '@xlaunch/sdk-client'
import { runUsageFromEvents } from './usage.ts'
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
 * Basename of the credential store inside a harness home, as the
 * credentials-local provider defines it (`packages/credentials/credentials-local/src/index.ts`,
 * `CREDENTIALS_FILENAME`); named here because this module copies the file
 * without depending on the provider.
 */
const CREDENTIAL_STORE_FILENAME = '.credentials.yaml'

/**
 * The harness-home files that can resolve a gateway credential, in the
 * credentials-local provider's layering order (store first, home `.env`
 * fallback second); the invocation-cwd `.env` layer belongs to the task
 * workspace and is not the driver's to move.
 */
const HOME_CREDENTIAL_FILES = [CREDENTIAL_STORE_FILENAME, '.env'] as const

/**
 * Copy the default home's credential files into a fresh driver-owned home, so
 * the child resolves the gateway key through the same store and `.env` layers
 * every harness launch does. Byte copies with owner-only permissions — the
 * key material is never read by this process. Absent layers are normal and
 * skipped; a copy that fails for any other reason fails the run loud.
 * @param home - the fresh driver-owned home to seed.
 * @param env - the environment whose `XLAUNCH_HOME` override selects the
 * default home, exactly as the child's resolution will.
 */
export async function seedLiveHomeCredentials(home: string, env: NodeJS.ProcessEnv): Promise<void> {
  const defaultHome = resolveXlaunchHome(undefined, env)
  for (const name of HOME_CREDENTIAL_FILES) {
    try {
      await copyFile(join(defaultHome, name), join(home, name))
      await chmod(join(home, name), 0o600)
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
  }
}

/**
 * Why no live run can carry a gateway credential, or `undefined` when one
 * resolves. The child resolves the route's key reference environment first,
 * then the credential store, then `.env` fallbacks. This driver boots a fresh
 * temp home seeded from the default home's credential files, so a key
 * resolves when the environment carries `XLAUNCH_API_KEY`, the driver was
 * handed a provisioned home, the gateway was repointed (that endpoint owns
 * authentication), or the default home holds a store or `.env` to seed from.
 * With none of those, the gateway would still send the request — with no
 * `authorization` header — and the remote endpoint answers a misleading
 * `401 Invalid API key` after a child spawn and a model call; the driver
 * refuses up front instead.
 * @param env - the environment the child will inherit.
 * @param options - the driver options the preflight consults: an explicit
 * `xlaunchHome` is operator-provisioned, so its store may hold the key.
 * @returns the driver failure message, or `undefined` when a credential resolves.
 */
export async function liveCredentialFailure(
  env: NodeJS.ProcessEnv,
  options: { readonly xlaunchHome?: string } = {},
): Promise<string | undefined> {
  if ((env[LIVE_GATEWAY_KEY_ENV] ?? '').trim() !== '') return undefined
  if (options.xlaunchHome !== undefined) return undefined
  if ((env[LIVE_GATEWAY_URL_ENV] ?? '').trim() !== '') return undefined
  const defaultHome = resolveXlaunchHome(undefined, env)
  for (const name of HOME_CREDENTIAL_FILES) {
    try {
      await stat(join(defaultHome, name))
      return undefined
    } catch (error: unknown) {
      // A stat error other than absence means the layer probably exists but
      // cannot be probed — leave the verdict to the child's own resolution,
      // which fails loud and names the file.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return undefined
    }
  }
  return `no resolvable gateway credential: ${LIVE_GATEWAY_KEY_ENV} is unset and the default`
    + ` XLAUNCH_HOME ${defaultHome} holds no ${CREDENTIAL_STORE_FILENAME} or .env to seed;`
    + ` set ${LIVE_GATEWAY_KEY_ENV}, point ${LIVE_GATEWAY_URL_ENV} at a local gateway (pnpm run mock:llm),`
    + ' or pass a provisioned xlaunchHome'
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

/** How many times one live run may honor a provider-declared capacity window. */
export const LIVE_CAPACITY_RETRIES = 2

/** Longest capacity window a retry honors; longer windows fail the run loud. */
export const LIVE_CAPACITY_MAX_WAIT_MS = 120_000

/**
 * The gateway's capacity-refusal wording (`packages/llm/llm-gateway/src/adapter.ts`,
 * `describeRefusal`: `<provider> has no capacity until <ISO>`); the turn-end
 * failure carries it as text, so the driver matches this exact phrase rather
 * than guessing at status classes.
 */
const CAPACITY_UNTIL_PATTERN = /has no capacity until (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)/u

/**
 * How long to wait before retrying a turn the gateway capacity-refused, or
 * `undefined` when the failure is not an honored capacity window (exhausted
 * attempts, past window, unparseable, or longer than {@link LIVE_CAPACITY_MAX_WAIT_MS}
 * — an endpoint down for minutes fails the run loud instead of stalling it).
 * @param turnFailure - the `liveTurnFailure` message of the finished attempt.
 * @param attempt - zero-based number of attempts already made.
 * @param now - the current epoch milliseconds.
 * @returns the retry delay in milliseconds, or `undefined` to fail the run.
 */
export function liveCapacityRetryDelayMs(turnFailure: string, attempt: number, now: number): number | undefined {
  if (attempt >= LIVE_CAPACITY_RETRIES) return undefined
  const match = CAPACITY_UNTIL_PATTERN.exec(turnFailure)
  if (match === null) return undefined
  const until = Date.parse(match[1] ?? '')
  if (!Number.isFinite(until)) return undefined
  const delay = Math.max(0, until - now)
  return delay <= LIVE_CAPACITY_MAX_WAIT_MS ? delay : undefined
}

/** Settle for a capacity window; a negative delay is clamped by the caller. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, ms) })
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
   * that exceeds `constraints.maxSteps`, or whose turn ended for any reason
   * other than `completed` (failed model call, cancellation, blocked tools),
   * fails the driver (`ok: false`) — the checks are not consulted for a run
   * that never genuinely attempted the task. One exception: a turn the
   * gateway capacity-refused with a declared retry window is retried on a
   * fresh session up to {@link LIVE_CAPACITY_RETRIES} times, waiting the
   * named window when it is at most {@link LIVE_CAPACITY_MAX_WAIT_MS} — the
   * provider's own word is that the request succeeds later, and unattended
   * runs hold the budget to take that word.
   * @param task - the task to drive.
   * @param workspace - absolute workspace root already holding the fixtures.
   * @returns the run outcome and final assistant text.
   */
  async run(task: TaskManifest, workspace: string): Promise<DriverRun> {
    const credentialFailure = await liveCredentialFailure(this.#options.env ?? process.env, this.#options)
    if (credentialFailure !== undefined) {
      return { ok: false, error: credentialFailure, stepsUsed: 0 }
    }
    const home = this.#options.xlaunchHome ?? await mkdtemp(join(tmpdir(), 'xlaunch-evals-home-'))
    const ownsHome = this.#options.xlaunchHome === undefined
    try {
      if (ownsHome) await seedLiveHomeCredentials(home, this.#options.env ?? process.env)
      for (let attempt = 0; ; attempt += 1) {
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
        const usage = runUsageFromEvents(result.events)
        const turnFailure = liveTurnFailure(result.events)
        if (turnFailure !== undefined) {
          const retryDelayMs = liveCapacityRetryDelayMs(turnFailure, attempt, Date.now())
          if (retryDelayMs === undefined) {
            return { ok: false, error: turnFailure, stepsUsed, finalResponse: result.finalResponse, usage }
          }
          await delay(retryDelayMs)
          continue
        }
        if (stepsUsed > task.constraints.maxSteps) {
          return {
            ok: false,
            error: `live run used ${String(stepsUsed)} steps but constraints.maxSteps is ${String(task.constraints.maxSteps)}`,
            stepsUsed,
            finalResponse: result.finalResponse,
            usage,
          }
        }
        return { ok: true, stepsUsed, finalResponse: result.finalResponse, usage }
      }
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
