/**
 * The spend-guard plugin body: token accounting, warning, and step
 * enforcement. Split from `index.ts` so the plugin shape stays a re-export
 * and this module owns the mechanics.
 *
 * Accounting observes `session/event` (pure fold — no appends inside the
 * dispatch boundary, where reentrant appends are rejected); the warning and
 * the ceiling notice are appended at the `agent/pre-step` boundary, the same
 * site compaction uses.
 * @module @xlaunch/spend-guard/guard
 */

import type { Agent, PreStepDecision } from '@xlaunch/agent'
import type { Context } from '@xlaunch/cordis'
import { BudgetLedger } from '@xlaunch/durable'
import type { Session } from '@xlaunch/session'
import { createUserMessage } from '@xlaunch/llm'
import z from '@xlaunch/schemastery'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Plugin config: the ceiling and the warn fraction, in billable tokens. */
export interface SpendGuardConfig {
  /**
   * Hard ceiling on billable tokens (uncached input + output) per session.
   * A session that reaches it cannot buy another model call this session.
   * Required: a guard without a number guards nothing.
   */
  readonly ceilingTokens: number
  /** Fraction of the ceiling that triggers the one-time warning. Defaults to 0.8. */
  readonly warnFraction?: number
  /**
   * Directory for the crash-safe spend journal; defaults to a temp location
   * keyed by session id. Set it to persist ceilings across restarts.
   */
  readonly journalDir?: string
}

export const Config = z.object({
  ceilingTokens: z.number(),
  warnFraction: z.number(),
  journalDir: z.string(),
})

export const inject = ['sessions'] as const

const PLUGIN_SOURCE = { kind: 'plugin', plugin: 'spend-guard' } as const

/**
 * The function-plugin body. Per session, cumulative billable tokens are
 * tracked from `assistant/message` usage deltas (the same last-wins rule the
 * token-meter's usage projection applies, so retried attempts never
 * double-count), persisted through a `BudgetLedger` keyed by the session's
 * journal directory, and enforced at `agent/pre-step`.
 * @param ctx - the composition context.
 * @param config - validated config; schemastery fills defaults.
 */
export function apply(ctx: Context, config: SpendGuardConfig): void {
  const ceiling = config.ceilingTokens
  if (!Number.isFinite(ceiling) || ceiling <= 0) {
    throw new Error('spend-guard: ceilingTokens must be a positive finite number')
  }
  const warnFraction = config.warnFraction ?? 0.8
  if (!Number.isFinite(warnFraction) || warnFraction <= 0 || warnFraction >= 1) {
    throw new Error('spend-guard: warnFraction must be between 0 and 1 (exclusive)')
  }

  interface SpendState {
    last: { turn: number; step: number; billableSample: number } | null
    billable: number
    warned: boolean
    exhausted: boolean
  }
  const states = new WeakMap<Session, SpendState>()
  const ledgers = new WeakMap<Session, BudgetLedger>()

  const stateFor = (session: Session): SpendState => {
    let state = states.get(session)
    if (state === undefined) {
      state = { last: null, billable: 0, warned: false, exhausted: false }
      states.set(session, state)
      // A pre-existing journal means this session (or its predecessor under
      // the same id) already spent: the ceiling accounts for it.
      state.billable = ledgerFor(session).spent()
    }
    return state
  }

  const ledgerFor = (session: Session): BudgetLedger => {
    let ledger = ledgers.get(session)
    if (ledger === undefined) {
      const dir = config.journalDir ?? join(tmpdir(), 'xlaunch-spend-guard', String(session.id))
      ledger = BudgetLedger.open(dir, ceiling)
      ledgers.set(session, ledger)
    }
    return ledger
  }

  const appendNotice = (session: Session, text: string, summary: string): void => {
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text }],
      source: { ...PLUGIN_SOURCE, form: 'notice', summary },
    }), { surfaceOp: 'append' })
  }

  // Pure accounting: fold usage deltas only. No appends here — the dispatch
  // boundary rejects reentrant appends, and the pre-step site owns notices.
  ctx.on('session/event', (session, event) => {
    if (event.type !== 'assistant/message') return
    const data = event.data as { turn?: unknown; step?: unknown; usage?: { inputTokens?: unknown; outputTokens?: unknown } | null }
    const turn = data.turn
    const step = data.step
    if (typeof turn !== 'number' || typeof step !== 'number') return
    const usageRecord = data.usage
    if (typeof usageRecord !== 'object' || usageRecord === null) return
    const input = typeof usageRecord.inputTokens === 'number' ? usageRecord.inputTokens : 0
    const output = typeof usageRecord.outputTokens === 'number' ? usageRecord.outputTokens : 0
    const sample = input + output

    const state = stateFor(session)
    // Last-wins per (turn, step): a retried attempt replaces its
    // predecessor's sample instead of stacking on it. The `session/event`
    // dispatch can observe one settlement more than once (validation and
    // publication stages); an identical sample for the same slot is idempotent.
    if (state.last !== null && state.last.turn === turn && state.last.step === step) {
      if (state.last.billableSample === sample) return
      const delta = sample - state.last.billableSample
      state.last = { turn, step, billableSample: sample }
      state.billable = Math.max(0, state.billable + delta)
    } else {
      state.last = { turn, step, billableSample: sample }
      state.billable += sample
    }

    if (state.billable > ledgerFor(session).spent()) {
      ledgerFor(session).spend(state.billable - ledgerFor(session).spent(), `session ${String(session.id)}`)
    }
  })

  ctx.on('agent/pre-step', async ({ agent }: { agent: Agent }, next): Promise<PreStepDecision> => {
    const session = agent.session
    const state = states.get(session)
    // No accounting yet (first step, no assistant message): nothing to
    // enforce and nothing to warn about — delegate immediately.
    if (state === undefined) return next()
    const { billable } = state
    if (billable >= ceiling) {
      if (!state.exhausted) {
        state.exhausted = true
        appendNotice(
          session,
          `Token budget exhausted: this session reached its ${String(ceiling)} billable-token ceiling, so further model calls are refused. Save your work and end the session; a new session starts with a fresh budget.`,
          'spend ceiling reached',
        )
      }
      return { kind: 'reject' }
    }
    if (!state.warned && billable >= ceiling * warnFraction) {
      state.warned = true
      appendNotice(
        session,
        `Token budget notice: this session has consumed ${String(billable)} billable tokens of its ${String(ceiling)} ceiling (${Math.round((billable / ceiling) * 100)}%). Wrap up efficiently; at the ceiling further model calls are refused.`,
        'spend warning',
      )
    }
    return next()
  })
}
