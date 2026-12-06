/**
 * Per-session token-budget guard. Provider-reported billable tokens
 * (uncached input + output) accumulate per session; at the configured warn
 * fraction the model receives a one-time durable notice, and at the ceiling
 * further steps are rejected — the same enforcement seam compaction uses,
 * so a ceiling stops the loop instead of silently buying one more model
 * call. Ceilings persist through `@xlaunch/durable`'s `BudgetLedger`, so a
 * crash cannot reset what a session already spent.
 * @module @xlaunch/spend-guard
 */

export { Config, apply, inject } from './guard.ts'
export type { SpendGuardConfig } from './guard.ts'

export const name = 'spend-guard'
