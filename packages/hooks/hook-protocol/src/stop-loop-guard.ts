/**
 * Bounded forced-continuation tracker for Stop hooks.
 *
 * Tracks consecutive blocking `Stop` hook decisions per agent owner (by object
 * identity in a `WeakMap` so ended sessions release naturally), surfacing
 * `stop_hook_active` and stopping runaway loops after a configurable cap.
 *
 * @module @xlaunch/hook-protocol/stop-loop-guard
 */

import { DEFAULT_STDERR_SUMMARY_MAX_CHARS } from './events.ts'
import { DEFAULT_HOOK_TIMEOUT_MS } from './runner.ts'
import type { CancellableHookAgent } from './session-start-gate.ts'

/** Default maximum consecutive forced continuations allowed per turn/burst. */
export const DEFAULT_MAX_STOP_CONTINUATIONS = 3

/** Per-agent tracker for consecutive Stop hook continuations. */
export interface StopLoopGuard {
  /** Maximum consecutive forced continuations permitted per burst. */
  readonly maxContinuations: number
  /** Whether a forced Stop continuation is currently active for `owner`. */
  isActive(owner: object): boolean
  /** Attempt to record another forced continuation; returns `false` once the cap is reached. */
  tryContinue(owner: object): boolean
  /** Clear continuation state for `owner` when a turn stops naturally or new user input arrives. */
  reset(owner: object): void
}

/**
 * Validate positive integer hook configuration options consistently across bridges.
 * @param pluginName - bridge name prefixed onto thrown errors.
 * @param fieldName - configuration key being checked.
 * @param value - runtime value that must be a positive integer.
 */
export function assertPositiveInteger(pluginName: string, fieldName: string, value: number): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${pluginName}: ${fieldName} must be a positive integer`)
  }
}

/**
 * Detect whether any step-entry message originated outside `pluginName` itself.
 * @param messages - incoming pre-step messages to inspect.
 * @param pluginName - own plugin identifier excluded from resetting the loop guard.
 * @returns `true` if any message did not come from `pluginName`.
 */
export function hasExternalMessage(
  messages: readonly { source: { kind: string; plugin?: string } }[],
  pluginName: string,
): boolean {
  return messages.some(message => message.source.kind !== 'plugin' || message.source.plugin !== pluginName)
}

/**
 * Create a per-owner Stop-hook continuation guard bounded to `maxContinuations`.
 * @param maxContinuations - positive integer limit on consecutive forced continuations.
 * @returns The {@link StopLoopGuard} instance.
 */
export function createStopLoopGuard(maxContinuations = DEFAULT_MAX_STOP_CONTINUATIONS): StopLoopGuard {
  if (!Number.isInteger(maxContinuations) || maxContinuations < 1) {
    throw new Error(`hook-protocol: maxStopContinuations must be a positive integer, got ${String(maxContinuations)}`)
  }
  const counts = new WeakMap<object, number>()
  return {
    maxContinuations,
    isActive(owner: object): boolean {
      return (counts.get(owner) ?? 0) > 0
    },
    tryContinue(owner: object): boolean {
      const current = counts.get(owner) ?? 0
      if (current >= maxContinuations) return false
      counts.set(owner, current + 1)
      return true
    },
    reset(owner: object): void {
      counts.delete(owner)
    },
  }
}

/**
 * Apply a merged `Stop` hook outcome to `guard`: steer on blocking decisions until
 * `guard.maxContinuations` is reached, otherwise warn and allow the turn to stop.
 * @param guard - stop-loop tracker for the bridge instance.
 * @param owner - agent instance owning the active stopping boundary.
 * @param outcome - merged decision and optional block reason from `Stop` hooks.
 * @param pluginName - bridge name used in warning messages when the cap hits.
 * @param steer - callback injecting a synthetic steering message on continuation.
 * @param warn - logger callback invoked when `maxStopContinuations` stops the burst.
 */
export function applyStopHookDecision(
  guard: StopLoopGuard,
  owner: object,
  outcome: { decision: string; reason?: string; stop?: boolean; stopReason?: string },
  pluginName: string,
  steer: (text: string) => void,
  warn: (message: string) => void,
): void {
  if (outcome.stop) {
    guard.reset(owner)
    const cancellable = owner as Partial<CancellableHookAgent>
    if (typeof cancellable.cancel === 'function') {
      cancellable.cancel({ kind: 'hook', reason: outcome.stopReason ?? 'halted by Stop hook' })
    }
    return
  }
  if (outcome.decision !== 'deny') {
    guard.reset(owner)
    return
  }
  if (guard.tryContinue(owner)) {
    steer(outcome.reason ?? 'continue: blocked by Stop hook')
    return
  }
  warn(`${pluginName}: Stop hook reached maxStopContinuations (${String(guard.maxContinuations)}); allowing turn to stop`)
  guard.reset(owner)
}

/** Resolved numeric runtime limits for a hook bridge plugin. */
export interface BridgeLimits {
  /** Validated character cap for persisted `hook/result` stderr summaries. */
  stderrSummaryMaxChars: number
  /** Bounded forced-continuation guard for `Stop` hooks. */
  stopLoop: StopLoopGuard
  /** Default per-hook command timeout in milliseconds. */
  defaultTimeoutMs: number
}

/**
 * Validate and resolve shared numeric bridge limits before config loading.
 * @param pluginName - bridge name used in validation errors.
 * @param config - raw bridge configuration fields.
 * @returns Validated {@link BridgeLimits} ready for hook execution.
 */
export function resolveBridgeLimits(
  pluginName: string,
  config: {
    stderrSummaryMaxChars?: number | undefined
    maxStopContinuations?: number | undefined
    defaultTimeoutMs?: number | undefined
  },
): BridgeLimits {
  const stderrSummaryMaxChars = config.stderrSummaryMaxChars ?? DEFAULT_STDERR_SUMMARY_MAX_CHARS
  assertPositiveInteger(pluginName, 'stderrSummaryMaxChars', stderrSummaryMaxChars)
  const maxStopContinuations = config.maxStopContinuations ?? DEFAULT_MAX_STOP_CONTINUATIONS
  assertPositiveInteger(pluginName, 'maxStopContinuations', maxStopContinuations)
  return {
    stderrSummaryMaxChars,
    stopLoop: createStopLoopGuard(maxStopContinuations),
    defaultTimeoutMs: config.defaultTimeoutMs ?? DEFAULT_HOOK_TIMEOUT_MS,
  }
}
