// @vitest-environment jsdom
import { Context } from '@xlaunch/cordis'
import { createUserMessage } from '@xlaunch/llm'
import { defineContentToolFixture } from '@xlaunch/tools'
import { SessionId, type SessionEvent } from '@xlaunch/session'
import AgentLoop from '@xlaunch/agent-loop'
import { mountAgentLoopTestDependencies } from '@xlaunch/agent-loop-testkit'
import { MockAdapter, textResponse, toolCallResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import * as SpendGuard from '@xlaunch/spend-guard'

/**
 * REAL-composition suite for the spend guard: a real agent loop with a
 * scripted adapter (the only mock — the model) drives sessions whose
 * provider-reported usage crosses the configured ceiling. Each scripted
 * `toolCallResponse` step reports 15 billable tokens (10 in + 5 out), so
 * ceilings are chosen in multiples of 15. The guard warns once at the warn
 * fraction and rejects further steps at the ceiling with durable notices.
 */

let root: string | undefined
const contexts: Context[] = []

afterEach(async () => {
  contexts.splice(0)
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

/** Boot the core spine + the guard with a fresh journal dir per test. */
async function harness(config: { ceilingTokens: number; warnFraction?: number; aggregateCeilingTokens?: number }): Promise<Context> {
  root = await mkdtemp(join(tmpdir(), 'xlaunch-spend-guard-'))
  const ctx = new Context()
  contexts.push(ctx)
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(AgentLoop, { agents: [] })
  ctx.tools.register(defineContentToolFixture({ name: 'probe', description: 'p', parameters: {}, async execute() { return [{ type: 'text', text: 'ok' }] } }))
  await ctx.plugin(SpendGuard, { ...config, journalDir: join(root, 'journal'), aggregateJournalDir: join(root, 'aggregate') })
  return ctx
}

function waitForIdle(ctx: Context, agent: import('@xlaunch/agent').Agent): Promise<void> {
  return new Promise((resolve) => { const d = ctx.on('agent/status', ({ agent: s, status: st }) => { if (s === agent && st === 'idle') { d(); resolve() } }) })
}

/** Durable plugin-notice user messages in the agent's log. */
function notices(agent: import('@xlaunch/agent').Agent): string[] {
  return agent.session.snapshotEvents()
    .filter((e): e is SessionEvent<'user/message'> => e.type === 'user/message' && e.data.source.kind !== 'user')
    .map(e => e.data.content.map(block => block.type === 'text' ? block.text : '').join('|'))
}

describe('spend guard — real composition', () => {
  it('warns once past the warn fraction and refuses further steps at the ceiling', async () => {
    // 5 tool-call steps × 15 tokens: cumulative 15, 30, 45… Ceiling 40,
    // warn at 0.5×40 = 20: step 3's boundary sees 30 ≥ 20 and warns, step 3
    // runs (45), and step 4's boundary sees 45 ≥ 40 and refuses — so the
    // warning and the exhaustion notice both land, with 3 calls bought.
    const ctx = await harness({ ceilingTokens: 40, warnFraction: 0.5 })
    const adapter = new MockAdapter([
      ...Array.from({ length: 5 }, (_, i) => toolCallResponse(`c${String(i)}`, 'probe', { q: i })),
    ])
    ctx.llm.registerAdapter(['mock'], adapter)
    const agent = await ctx.agentLoop.create(SessionId('warn-ceiling'), { provider: 'mock', model: 'mock' })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agent)

    const found = notices(agent)
    expect(found.some(text => text.includes('Token budget notice'))).toBe(true)
    expect(found.some(text => text.includes('Token budget exhausted'))).toBe(true)
    // The loop never bought a fourth call: exactly three model invocations.
    expect(adapter.requests).toHaveLength(3)
  })

  it('keeps a session under the ceiling completely untouched', async () => {
    // 2 steps × 15 = 30 billable, ceiling 100 (warn at 80): every boundary
    // is under both thresholds — no notices, every scripted call runs.
    const ctx = await harness({ ceilingTokens: 100, warnFraction: 0.8 })
    const adapter = new MockAdapter([
      toolCallResponse('c0', 'probe', { q: 0 }),
      toolCallResponse('c1', 'probe', { q: 1 }),
      textResponse('done'), // completes the turn after the second step
    ])
    ctx.llm.registerAdapter(['mock'], adapter)
    const agent = await ctx.agentLoop.create(SessionId('under-ceiling'), { provider: 'mock', model: 'mock' })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agent)

    expect(notices(agent)).toHaveLength(0)
    // Two tool-call steps plus the turn-completing text response.
    expect(adapter.requests).toHaveLength(3)
  })

  it('persists spend across a guard restart: a fresh plugin instance sees the spent journal', async () => {
    // Session A spends 30 of 40; then a brand-new guard instance (fresh
    // plugin fiber, same journal) sees the durable 30, and a second session
    // on the same journal ceiling is refused after one more 15-token step
    // (journal total 45 > 40).
    const ctx = await harness({ ceilingTokens: 40 })
    const adapter = new MockAdapter([
      toolCallResponse('a0', 'probe', { q: 0 }),
      toolCallResponse('a1', 'probe', { q: 1 }),
      textResponse('done'), // completes the turn after the second step
    ])
    ctx.llm.registerAdapter(['mock'], adapter)
    const agent = await ctx.agentLoop.create(SessionId('restart-persist'), { provider: 'mock', model: 'mock' })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agent)
    // Two tool-call steps plus the turn-completing text response.
    expect(adapter.requests).toHaveLength(3)

    const ctx2 = new Context()
    contexts.push(ctx2)
    await mountAgentLoopTestDependencies(ctx2)
    await ctx2.plugin(AgentLoop, { agents: [] })
    ctx2.tools.register(defineContentToolFixture({ name: 'probe', description: 'p', parameters: {}, async execute() { return [{ type: 'text', text: 'ok' }] } }))
    await ctx2.plugin(SpendGuard, { ceilingTokens: 40, journalDir: join(root!, 'journal') })
    const adapter2 = new MockAdapter([
      toolCallResponse('b0', 'probe', { q: 2 }),
      toolCallResponse('b1', 'probe', { q: 3 }),
    ])
    ctx2.llm.registerAdapter(['mock'], adapter2)
    const agent2 = await ctx2.agentLoop.create(SessionId('restart-persist-2'), { provider: 'mock', model: 'mock' })
    agent2.followup(createUserMessage({ content: [{ type: 'text', text: 'continue' }], source: { kind: 'user' } }))
    await waitForIdle(ctx2, agent2)

    // One more step brought the journal to 45 > 40; the second step refused.
    expect(adapter2.requests).toHaveLength(1)
    expect(notices(agent2).some(text => text.includes('Token budget exhausted'))).toBe(true)
  })

  it('aggregate ceiling refuses a FRESH session whose own budget is untouched (audit S2/M1)', async () => {
    // A spends 30 (2 tool steps, then the turn-completing text). B's steps
    // push the shared aggregate past 50, and the next boundary refuses on the
    // AGGREGATE even though B's own 100 budget is barely touched — the
    // subagent/webhook multiplication this closes. After exhaustion, A (whose
    // own budget is fine) is refused too: the aggregate is harness-wide.
    const ctx = await harness({ ceilingTokens: 100, aggregateCeilingTokens: 50 })
    const adapterA = new MockAdapter([
      toolCallResponse('a0', 'probe', { q: 0 }),
      toolCallResponse('a1', 'probe', { q: 1 }),
      textResponse('done'),
    ])
    ctx.llm.registerAdapter(['mock'], adapterA)
    const agentA = await ctx.agentLoop.create(SessionId('aggregate-a'), { provider: 'mock', model: 'mock' })
    agentA.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agentA)
    expect(adapterA.requests).toHaveLength(3)
    expect(notices(agentA)).toHaveLength(0)

    const adapterB = new MockAdapter(Array.from({ length: 4 }, (_, i) => toolCallResponse(`b${String(i)}`, 'probe', { q: i })))
    ctx.llm.registerAdapter(['mock-b'], adapterB)
    const agentB = await ctx.agentLoop.create(SessionId('aggregate-b'), { provider: 'mock-b', model: 'mock' })
    agentB.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agentB)

    // B's own ceiling (100) was never reached; the AGGREGATE stopped it.
    expect(adapterB.requests.length).toBeLessThan(4)
    expect(notices(agentB).some(text => text.includes('Aggregate token budget exhausted'))).toBe(true)

    // Harness-wide by design: A — whose own budget is untouched — is refused
    // on its next turn, and no further adapter traffic happens at all.
    const total = adapterA.requests.length + adapterB.requests.length
    agentA.followup(createUserMessage({ content: [{ type: 'text', text: 'again' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agentA)
    expect(adapterA.requests).toHaveLength(3)
    expect(adapterA.requests.length + adapterB.requests.length).toBe(total)
    expect(notices(agentA).some(text => text.includes('Aggregate token budget exhausted'))).toBe(true)
  })

  it('without aggregateCeilingTokens nothing harness-wide intervenes (per-session only)', async () => {
    // Same two-session shape with no aggregate ceiling: both sessions complete
    // their turns undisturbed, and neither sees an aggregate notice.
    const ctx = await harness({ ceilingTokens: 100 })
    const adapterA = new MockAdapter([
      toolCallResponse('a0', 'probe', { q: 0 }),
      toolCallResponse('a1', 'probe', { q: 1 }),
      textResponse('done'),
    ])
    ctx.llm.registerAdapter(['mock'], adapterA)
    const adapterB = new MockAdapter([
      toolCallResponse('b0', 'probe', { q: 0 }),
      toolCallResponse('b1', 'probe', { q: 1 }),
      textResponse('done'),
    ])
    ctx.llm.registerAdapter(['mock-b'], adapterB)
    const agentA = await ctx.agentLoop.create(SessionId('no-agg-a'), { provider: 'mock', model: 'mock' })
    agentA.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agentA)
    const agentB = await ctx.agentLoop.create(SessionId('no-agg-b'), { provider: 'mock-b', model: 'mock' })
    agentB.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agentB)
    expect(adapterA.requests).toHaveLength(3)
    expect(adapterB.requests).toHaveLength(3)
    expect(notices(agentA)).toHaveLength(0)
    expect(notices(agentB)).toHaveLength(0)
  })
})
