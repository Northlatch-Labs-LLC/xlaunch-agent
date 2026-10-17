/**
 * The `/cost` chat command: renders this session's cumulative token
 * accounting from the `tokenUsage` projection — the same fold the occupancy
 * UI and compaction decisions read — so one number set answers "what has
 * this session spent". No model call, no new measurement.
 * @module @xlaunch/command-cost
 */

import type { CommandInvocation, CommandResult } from '@xlaunch/commands'
import type { Context } from '@xlaunch/cordis'
import type { SessionProjectionRegistry } from '@xlaunch/session-projection'
import { cacheHitRatio } from '@xlaunch/token-meter'
import type { TokenUsageProjection } from '@xlaunch/token-meter'

declare module '@xlaunch/cordis' {
  interface Context {
    sessionProjections: SessionProjectionRegistry
  }
}

export const name = 'command-cost'

/** Service dependencies: the command registry and the projection registry. */
export const inject = ['commands', 'sessionProjections'] as const

/** Render the hit ratio; undefined means no input was consumed yet. */
function renderHitRatio(ratio: number | undefined): string {
  return ratio === undefined ? 'n/a (no input yet)' : `${(ratio * 100).toFixed(1)}% of input served from cache`
}

/**
 * Render one usage bucket set as the model- and human-facing report lines.
 * Split from `apply` so the spec drives the exact visible text.
 * @param totals - the session's cumulative usage buckets.
 * @returns the report text.
 */
export function renderCostReport(totals: TokenUsageProjection): string {
  const billable = totals.uncachedInputTokens + totals.outputTokens
  const lines = [
    'Session token accounting (provider-reported):',
    `- input (uncached): ${String(totals.uncachedInputTokens)}`,
    `- output: ${String(totals.outputTokens)}`,
    `- billable (input + output): ${String(billable)}`,
    `- cache reads: ${String(totals.cacheReadTokens)} (priced far below input; free context reuse)`,
    `- cache writes: ${String(totals.cacheWriteTokens)}`,
    `- cache hit ratio: ${renderHitRatio(cacheHitRatio(totals))}`,
  ]
  return lines.join('\n')
}

/**
 * Register the `/cost` command. Reads one projection snapshot — never makes
 * a model call — and answers with the rendered accounting.
 * @param ctx - the composition context carrying `commands` and
 *   `sessionProjections`.
 */
export function apply(ctx: Context): void {
  ctx.effect(function* () {
    yield ctx.commands.register({
      name: 'cost',
      description: 'Show this session\u2019s token and cache accounting',
      handler: (invocation: CommandInvocation): CommandResult => {
        const snapshot = ctx.sessionProjections.snapshot(invocation.agent.session, ['tokenUsage'])
        const totals = (snapshot.values.tokenUsage) ?? {
          uncachedInputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        }
        return { kind: 'success', text: renderCostReport(totals) }
      },
    })
  }, 'command-cost lifecycle')
}
