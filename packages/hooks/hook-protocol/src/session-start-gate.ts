/**
 * Session-start quiescence gating and run-level halt propagation shared across
 * external hook bridges (`hooks-claude-code`, `hooks-codex`).
 * @module @xlaunch/hook-protocol/session-start-gate
 */

import type { DetachedRuns } from './detached.ts'
import type { MergedHookOutcome } from './merge.ts'
import { hasExternalMessage, type StopLoopGuard } from './stop-loop-guard.ts'

/** Minimal agent cancellation contract required to honor `continue: false`. */
export interface CancellableHookAgent {
  /** Abort the active run with a durable hook cancellation cause. */
  cancel(cause: { readonly kind: 'hook'; readonly reason: string }): void
}

/** Result returned by {@link awaitPreStepGate}. */
export type PreStepGateResult<Message> =
  | { readonly halt: true }
  | { readonly halt: false; readonly messages: readonly Message[] }

/**
 * Per-bridge coordinator that holds first-turn entry until any detached
 * `SessionStart` hooks for the same session have settled, and hands off
 * deferred `SessionStart` messages directly to the waiting pre-step boundary so
 * they reach the first model request instead of missing the already-claimed inbox.
 */
export interface SessionStartGate<Message = unknown> {
  /**
   * Record detached `SessionStart` work for `sessionId`. Multiple calls chain in
   * registration order and automatically prune when the latest settles.
   * @param sessionId - stable session identifier owning the agent.
   * @param work - detached hook promise whose rejection must already be handled.
   */
  track(sessionId: string, work: Promise<void>): void
  /**
   * Hand `message` directly to an active {@link waitFor} caller on `sessionId`
   * if one has already claimed the first-turn inbox.
   * @param sessionId - stable session identifier owning the agent.
   * @param message - synthetic context message built from `SessionStart` output.
   * @returns `true` if a waiting pre-step accepted the message, `false` when the
   *   caller should inject through the normal agent inbox.
   */
  deliver(sessionId: string, message: Message): boolean
  /**
   * Record a `continue: false` halt emitted by `SessionStart` when no active
   * turn is running yet so the upcoming pre-step still honors the stop request.
   * @param sessionId - stable session identifier owning the agent.
   * @param reason - stop reason from the merged `SessionStart` outcome.
   */
  markStopped(sessionId: string, reason: string): void
  /**
   * Consume any pending `SessionStart` stop reason recorded for `sessionId`.
   * @param sessionId - stable session identifier owning the agent.
   * @returns the stop reason if `SessionStart` requested a halt, else `undefined`.
   */
  consumeStop(sessionId: string): string | undefined
  /**
   * Wait for any tracked `SessionStart` work on `sessionId` before advancing the
   * first turn, waking early without leaking listeners if `signal` aborts.
   * @param sessionId - stable session identifier to gate.
   * @param signal - optional step-entry abort signal.
   * @returns any deferred `SessionStart` context messages delivered while waiting.
   */
  waitFor(sessionId: string, signal?: AbortSignal): Promise<readonly Message[]>
  /**
   * Forget tracked state for `sessionId`, or for all sessions when omitted.
   * @param sessionId - optional session identifier to clear.
   */
  clear(sessionId?: string): void
}

/**
 * Create a {@link SessionStartGate} coordinator for one bridge instance.
 * @returns the new coordinator.
 */
export function createSessionStartGate<Message = unknown>(): SessionStartGate<Message> {
  const pending = new Map<string, Promise<void>>()
  const waiters = new Map<string, Message[]>()
  const stopped = new Map<string, string>()
  return {
    track(sessionId: string, work: Promise<void>): void {
      if (sessionId.length === 0) return
      const previous = pending.get(sessionId)
      const chained = (previous ? previous.then(() => work, () => work) : work)
        .catch(() => undefined)
      const entry = chained.finally(() => {
        if (pending.get(sessionId) === entry) {
          pending.delete(sessionId)
        }
      })
      pending.set(sessionId, entry)
    },
    deliver(sessionId: string, message: Message): boolean {
      const queue = waiters.get(sessionId)
      if (!queue) return false
      queue.push(message)
      return true
    },
    markStopped(sessionId: string, reason: string): void {
      if (sessionId.length === 0) return
      stopped.set(sessionId, reason)
    },
    consumeStop(sessionId: string): string | undefined {
      const reason = stopped.get(sessionId)
      if (reason !== undefined) stopped.delete(sessionId)
      return reason
    },
    async waitFor(sessionId: string, signal?: AbortSignal): Promise<readonly Message[]> {
      const inflight = pending.get(sessionId)
      if (!inflight || signal?.aborted) return []
      const inbox: Message[] = []
      waiters.set(sessionId, inbox)
      let onAbort: (() => void) | undefined
      try {
        if (!signal) {
          await inflight
        } else {
          await Promise.race([
            inflight,
            new Promise<void>((resolve) => {
              onAbort = (): void => { resolve() }
              signal.addEventListener('abort', onAbort, { once: true })
            }),
          ])
        }
      } finally {
        waiters.delete(sessionId)
        if (onAbort && signal) {
          signal.removeEventListener('abort', onAbort)
        }
      }
      return inbox
    },
    clear(sessionId?: string): void {
      if (sessionId === undefined) {
        pending.clear()
        waiters.clear()
        stopped.clear()
      } else {
        pending.delete(sessionId)
        waiters.delete(sessionId)
        stopped.delete(sessionId)
      }
    },
  }
}

/**
 * Enforce `continue: false` (`merged.stop`) by cancelling `agent` with a typed
 * `hook` cancellation cause and returning the stop reason for the bridge edge.
 * @param agent - target agent, or `undefined` when a hook fired outside an agent.
 * @param merged - folded hook outcome from {@link mergeHookOutputs}.
 * @param point - hook event name used when no explicit `stopReason` was provided.
 * @returns the halt reason when `merged.stop` is true, otherwise `undefined`.
 */
export function haltAgentIfRequested(
  agent: CancellableHookAgent | undefined,
  merged: MergedHookOutcome,
  point: string,
): string | undefined {
  if (!merged.stop) return undefined
  const reason = merged.stopReason ?? `halted by ${point} hook`
  agent?.cancel({ kind: 'hook', reason })
  return reason
}

/**
 * Run detached `SessionStart` work under both {@link DetachedRuns} quiescence and
 * {@link SessionStartGate}, delivering any injected context directly to an
 * already-waiting pre-step or falling back to `inject`.
 * @param gate - per-bridge session-start coordinator.
 * @param detached - per-bridge detached-runs tracker.
 * @param sessionId - stable session identifier owning `agent`.
 * @param agent - target agent receiving context or cancellation.
 * @param run - promise resolving to the merged `SessionStart` outcome.
 * @param contextOf - builds a synthetic user message from merged output.
 * @param warn - logger callback invoked when the detached run rejects.
 */
export function trackSessionStart<Message>(
  gate: SessionStartGate<Message>,
  detached: DetachedRuns,
  sessionId: string,
  agent: CancellableHookAgent & { inject(message: Message): void },
  run: Promise<MergedHookOutcome>,
  contextOf: (merged: MergedHookOutcome) => Message | undefined,
  warn: (error: unknown) => void,
): void {
  const work = run
    .then((merged) => {
      const context = contextOf(merged)
      if (context !== undefined && !gate.deliver(sessionId, context)) {
        agent.inject(context)
      }
      const stopReason = haltAgentIfRequested(agent, merged, 'SessionStart')
      if (stopReason !== undefined) gate.markStopped(sessionId, stopReason)
    })
    .catch((error: unknown) => {
      warn(error)
    })
  detached.track(work)
  gate.track(sessionId, work)
}

/**
 * Wait at `agent/pre-step` for any pending `SessionStart` work on `sessionId`,
 * cancelling cleanly if `SessionStart` emitted `continue: false`.
 * @param gate - per-bridge session-start coordinator.
 * @param agent - target agent for this step.
 * @param sessionId - stable session identifier owning `agent`.
 * @param signal - step-entry abort signal.
 * @returns halt indicator or deferred `SessionStart` context messages to prepend/append.
 */
export async function awaitPreStepGate<Message>(
  gate: SessionStartGate<Message>,
  agent: CancellableHookAgent,
  sessionId: string,
  signal: AbortSignal,
): Promise<PreStepGateResult<Message>> {
  const messages = await gate.waitFor(sessionId, signal)
  const stopReason = gate.consumeStop(sessionId)
  if (signal.aborted || stopReason !== undefined) {
    if (stopReason !== undefined) agent.cancel({ kind: 'hook', reason: stopReason })
    return { halt: true }
  }
  return { halt: false, messages }
}

/** Structural pre-step waterfall decision shape compatible with `@xlaunch/agent`. */
export type HookPreStepDecision<Message> =
  | { kind: 'reject' }
  | { kind: 'enter'; messages: Message[]; startsRequestSeries?: true }

/**
 * Shared `agent/pre-step` bridge handler: awaits the session-start gate, resets
 * the Stop-loop guard on external input, runs `UserPromptSubmit`, enforces
 * `continue: false` / `deny`, and merges deferred + prompt contexts into an
 * `enter` decision.
 * @param opts - per-invocation bridge context and dialect callbacks.
 * @returns the resolved pre-step decision.
 */
export async function runPreStepBridge<Message extends { source: { kind: string; plugin?: string } }>(opts: {
  readonly gate: SessionStartGate<Message>
  readonly stopLoop: StopLoopGuard
  readonly pluginName: string
  readonly agent: CancellableHookAgent & { readonly session: { readonly header: { readonly id: string } } }
  readonly messages: readonly Message[]
  readonly signal: AbortSignal
  readonly runUserPrompt: () => Promise<MergedHookOutcome>
  readonly contextOf: (merged: MergedHookOutcome) => Message | undefined
  readonly next: () => Promise<HookPreStepDecision<Message>>
}): Promise<HookPreStepDecision<Message>> {
  const startGate = await awaitPreStepGate(opts.gate, opts.agent, opts.agent.session.header.id, opts.signal)
  if (startGate.halt) return { kind: 'reject' }
  if (opts.messages.length === 0 && startGate.messages.length === 0) return opts.next()
  if (hasExternalMessage(opts.messages, opts.pluginName)) opts.stopLoop.reset(opts.agent)
  const merged = await opts.runUserPrompt()
  if (haltAgentIfRequested(opts.agent, merged, 'UserPromptSubmit') !== undefined || merged.decision === 'deny') {
    return { kind: 'reject' }
  }
  const downstream = await opts.next()
  const ours = opts.contextOf(merged)
  const additions = ours ? [...startGate.messages, ours] : [...startGate.messages]
  if (additions.length === 0 || downstream.kind !== 'enter') return downstream
  return {
    ...downstream,
    messages: [...downstream.messages, ...additions],
  }
}
