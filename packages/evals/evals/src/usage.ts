/**
 * Per-run token accounting for evals: sums the provider-reported usage the
 * session log already carries into one {@link RunUsage} row per task, and
 * optionally prices it through an operator-supplied per-million price map.
 * The harness measures tokens — the currency it controls — exactly, from
 * provider usage; USD is derived only when prices are explicitly configured
 * and is never invented for unknown models.
 * @module @xlaunch/evals/usage
 */

import type { TokenUsage } from '@xlaunch/llm'

/** Provider-reported token totals for one eval run, summed across requests. */
export interface RunUsage {
  /** Summed provider-reported input tokens (excluding cache reads). */
  readonly inputTokens: number
  /** Summed provider-reported output tokens. */
  readonly outputTokens: number
  /** Summed provider-reported cache-read tokens; 0 when the provider reports none. */
  readonly cacheReadTokens: number
  /** Summed provider-reported cache-write tokens; 0 when the provider reports none. */
  readonly cacheWriteTokens: number
}

/** Per-million-token prices for one model, as operators configure them. */
export interface ModelPrice {
  /** USD per million input tokens (cache misses). */
  readonly inputPerMTok: number
  /** USD per million output tokens. */
  readonly outputPerMTok: number
  /** USD per million cache-read tokens; defaults to `inputPerMTok` when omitted. */
  readonly cacheReadPerMTok?: number
  /** USD per million cache-write tokens; defaults to `inputPerMTok` when omitted. */
  readonly cacheWritePerMTok?: number
}

/** Operator-supplied price map: model id → price. Absent model = no USD figure. */
export type PriceMap = Readonly<Record<string, ModelPrice>>

/**
 * Sum one provider usage record into a mutable accumulator.
 * @param usage - the `assistant/message` event's `usage` record.
 * @param into - the accumulator to add into.
 */
function accumulate(usage: TokenUsage, into: { input: number; output: number; cacheRead: number; cacheWrite: number }): void {
  into.input += usage.inputTokens
  into.output += usage.outputTokens
  into.cacheRead += usage.cacheReadTokens ?? 0
  into.cacheWrite += usage.cacheWriteTokens ?? 0
}

/**
 * Extract one run's token totals from the session events a driver observed.
 * Only `assistant/message` events carry usage; malformed or missing records
 * contribute zero — a provider that reports no usage yields the zero-usage
 * row rather than a failure, so token accounting degrades to absent instead
 * of failing an otherwise-valid run.
 * @param events - the driver's session events in wire order.
 * @returns the summed usage; all-zero when no event reports usage.
 */
export function runUsageFromEvents(events: readonly { type: string; data: unknown }[]): RunUsage {
  const into = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  for (const event of events) {
    if (event.type !== 'assistant/message') continue
    const data = event.data as { usage?: unknown } | undefined
    const usage = data?.usage
    if (typeof usage !== 'object' || usage === null) continue
    const record = usage as { inputTokens?: unknown; outputTokens?: unknown; cacheReadTokens?: unknown; cacheWriteTokens?: unknown }
    if (typeof record.inputTokens !== 'number' || typeof record.outputTokens !== 'number') continue
    accumulate({
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      ...typeof record.cacheReadTokens === 'number' ? { cacheReadTokens: record.cacheReadTokens } : {},
      ...typeof record.cacheWriteTokens === 'number' ? { cacheWriteTokens: record.cacheWriteTokens } : {},
    }, into)
  }
  return {
    inputTokens: into.input,
    outputTokens: into.output,
    cacheReadTokens: into.cacheRead,
    cacheWriteTokens: into.cacheWrite,
  }
}

/** Zero usage: the mock-driver shape and the no-usage-provider fallback. */
export const ZERO_USAGE: RunUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
}

/**
 * Price one usage row in USD from an explicit price map.
 * @param usage - the run's summed token counts.
 * @param model - the model id the run used.
 * @param prices - operator-supplied per-million price map.
 * @returns the USD cost, or `undefined` when the model is absent from the
 * map — absent pricing is reported as unknown, never defaulted.
 */
export function priceUsage(usage: RunUsage, model: string | undefined, prices: PriceMap): number | undefined {
  if (model === undefined) return undefined
  const price = prices[model]
  if (price === undefined) return undefined
  const cacheRead = price.cacheReadPerMTok ?? price.inputPerMTok
  const cacheWrite = price.cacheWritePerMTok ?? price.inputPerMTok
  const perMTok = (tokens: number, unit: number): number => (tokens / 1_000_000) * unit
  return perMTok(usage.inputTokens, price.inputPerMTok)
    + perMTok(usage.outputTokens, price.outputPerMTok)
    + perMTok(usage.cacheReadTokens, cacheRead)
    + perMTok(usage.cacheWriteTokens, cacheWrite)
}
