// @vitest-environment jsdom
import { Context } from '@xlaunch/cordis'
import type { SessionEvent } from '@xlaunch/session'
import { SessionId } from '@xlaunch/session'
import { describe, expect, it } from 'vitest'
import * as CommandCost from '@xlaunch/command-cost'

/**
 * The `/cost` command: renders the cumulative token accounting from the
 * tokenUsage projection — the same fold the occupancy UI reads. Seeded
 * assistant usage events drive the real projection; the assertion targets
 * the exact visible report lines.
 */

/** Seed one assistant usage event into a real projection-driven context. */
async function seededContext(usage: { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number }[]): Promise<{ ctx: Context; session: ReturnType<Context['sessions']['create']> }> {
  const ctx = new Context()
  const { mountAgentLoopTestDependencies } = await import('@xlaunch/agent-loop-testkit')
  const TokenMeter = (await import('@xlaunch/token-meter')).default
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(TokenMeter)
  await ctx.plugin(CommandCost)
  // Drive the real projection fold with assistant/message events the way the
  // agent loop appends them; turn/step pairs are distinct samples.
  const session = ctx.sessions.create(SessionId('cost-probe'))
  for (const [index, u] of usage.entries()) {
    session.append('assistant/message', {
      turn: index + 1,
      step: 1,
      message: { id: `m${String(index)}`, role: 'assistant', content: [{ type: 'text', text: 'x' }] },
      stream: [],
      usage: u,
    } as unknown as SessionEvent<'assistant/message'>['data'], { surfaceOp: 'append' })
  }
  return { ctx, session }
}

describe('/cost command', () => {
  it('renders the cumulative accounting with billable and cache lines', async () => {
    const { ctx, session } = await seededContext([
      { inputTokens: 100, outputTokens: 50, cacheReadTokens: 400, cacheWriteTokens: 25 },
      { inputTokens: 80, outputTokens: 30 },
    ])
    // The same fold /cost reads: assert the numbers first, then the pinned
    // render shape through renderCostReport.
    const snapshot = ctx.sessionProjections.snapshot(session, ['tokenUsage'])
    const totals = snapshot.values.tokenUsage as {
      uncachedInputTokens: number
      outputTokens: number
      cacheReadTokens: number
      cacheWriteTokens: number
    }
    expect(totals).toEqual({ uncachedInputTokens: 180, outputTokens: 80, cacheReadTokens: 400, cacheWriteTokens: 25 })

    const text = CommandCost.renderCostReport(totals)
    expect(text).toContain('input (uncached): 180')
    expect(text).toContain('output: 80')
    expect(text).toContain('billable (input + output): 260')
    expect(text).toContain('cache reads: 400')
    expect(text).toContain('cache writes: 25')
    expect(text).toContain('cache hit ratio: 69.0% of input served from cache')
  })

  it('renders an all-zero report for a session with no usage', () => {
    const text = CommandCost.renderCostReport({ uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
    expect(text).toContain('billable (input + output): 0')
    expect(text).toContain('cache hit ratio: n/a (no input yet)')
  })
})
