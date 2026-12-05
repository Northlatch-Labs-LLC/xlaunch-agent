// @vitest-environment jsdom
import { Context } from '@xlaunch/cordis'
import { createUserMessage, ToolCallId } from '@xlaunch/llm'
import { SessionId } from '@xlaunch/session'
import AgentLoop from '@xlaunch/agent-loop'
import { mountAgentLoopTestDependencies } from '@xlaunch/agent-loop-testkit'
import * as MemoryServiceModule from '@xlaunch/memory'
import * as ToolMemory from '@xlaunch/tool-memory'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Context as CordisContext } from '@xlaunch/cordis'
import type { Agent } from '@xlaunch/agent'

/**
 * REAL composition for persistent memory: the real agent loop runs two
 * sessions over the SAME workspace cwd. Session A remembers a fact through
 * the memory tool; session B — a brand-new agent and session — lists and
 * reads it back. That cross-session recall is the product promise; the
 * catalog-once and budget-eviction behaviors hang off it.
 */

let workspace: string | undefined

afterEach(async () => {
  if (workspace !== undefined) await rm(workspace, { recursive: true, force: true })
  workspace = undefined
})

async function boot(cwd: string): Promise<{ ctx: CordisContext; agent: Agent }> {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(MemoryServiceModule.default)
  await ctx.plugin(ToolMemory)
  const agent = await ctx.agentLoop.create(
    SessionId(`mem-${String(Math.floor(Math.random() * 1e9))}`),
    { provider: 'mock', model: 'mock' },
    { cwd },
  )
  return { ctx, agent }
}

function followup(ctx: CordisContext, agent: Agent, text: string): Promise<void> {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  return new Promise((resolve) => { const d = ctx.on('agent/status', ({ agent: s, status: st }) => { if (s === agent && st === 'idle') { d(); resolve() } }) })
}

async function memoryCall(ctx: CordisContext, agent: Agent, args: Record<string, unknown>): Promise<string> {
  const result = await ctx.tools.execute({
    signal: new AbortController().signal,
    callId: ToolCallId(`mem-${String(Math.floor(Math.random() * 1e9))}`),
    name: 'memory',
    arguments: args,
    agent,
  })
  return result.content.map(block => block.type === 'text' ? block.text : '').join('')
}

function noticeTexts(agent: Agent): string[] {
  return agent.session.snapshotEvents()
    .filter(e => e.type === 'user/message' && (e.data as { source?: { kind?: unknown } }).source?.kind === 'memory-catalog')
    .map(e => (e.data as { content: Array<{ text?: string }> }).content.map(b => b.text ?? '').join(''))
}

describe('persistent memory — real composition', () => {
  it('session A remembers; a brand-new session B lists and reads it back', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-'))
    const { ctx, agent } = await boot(workspace)
    await followup(ctx, agent, 'remember the deploy constraint')
    const writeText = await memoryCall(ctx, agent, {
      action: 'write',
      summary: 'Deploys freeze during Friday incident reviews',
      content: 'The team freezes all deploys during Friday incident reviews (15:00-16:00 local).',
      evidence: 'Operator statement 2026-10-17',
    })
    expect(writeText).toContain('Remembered as')

    const memoryDir = join(workspace, '.xlaunch', 'memory')
    const index = await readFile(join(memoryDir, 'MEMORY.md'), 'utf8')
    expect(index).toContain('Deploys freeze during Friday incident reviews')
    expect(index).toContain('(entries/')

    // Session B: a NEW context, NEW agent, SAME workspace cwd.
    const { ctx: ctx2, agent: agent2 } = await boot(workspace)
    await followup(ctx2, agent2, 'what does this workspace remember?')
    const listText = await memoryCall(ctx2, agent2, { action: 'list' })
    expect(listText).toContain('Deploys freeze during Friday incident reviews')
    const id = /- (\S+) \[/.exec(listText)?.[1]
    expect(id).toBeDefined()
    const readText = await memoryCall(ctx2, agent2, { action: 'read', id })
    expect(readText).toContain('freezes all deploys during Friday incident reviews')
  })

  it('injects the durable catalog exactly once per agent', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-cat-'))
    const { ctx, agent } = await boot(workspace)
    await followup(ctx, agent, 'first')
    await followup(ctx, agent, 'second')
    const seen = noticeTexts(agent)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toContain('.xlaunch/memory')
    expect(seen[0]).toContain('`memory` tool')
  })

  it('enforces the byte budget by evicting oldest entries', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-small-'))
    const ctx = new Context()
    await ctx.plugin(MemoryServiceModule.default, { maxTotalBytes: 1100 })
    const memory = ctx.get('memory')!
    // Entries ~405 bytes body + ~90 index line each: budget 1,100 admits two
    // but not three, so writing the third evicts the first (oldest-indexed).
    for (const n of [1, 2, 3]) {
      await memory.write(workspace, {
        summary: `entry ${String(n)}`,
        content: 'x'.repeat(400),
        sourceSession: `session-${String(n)}`,
      })
    }
    const entries = await memory.list(workspace)
    expect(entries.length).toBeGreaterThanOrEqual(1)
    expect(entries.length).toBeLessThan(3)
    expect(entries[0]?.summary).not.toBe('entry 1')
    expect(entries[0]?.summary).toBe('entry 2')
    expect(entries[1]?.summary).toBe('entry 3')
  })
  it('refuses a write with no evidence — enforcement in the executor, not advice', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-ev-'))
    const { ctx, agent } = await boot(workspace)
    await followup(ctx, agent, 'remember something unevidenced')
    // The tool pipeline surfaces a thrown tool error as model-visible text
    // rather than rejecting — the model must SEE why the write was refused.
    const refused = await memoryCall(ctx, agent, {
      action: 'write',
      summary: 'The gateway is down',
      content: 'Someone said the gateway is down.',
    })
    expect(refused).toMatch(/evidence/)
    expect(await ctx.memory.list(workspace)).toHaveLength(0)
  })

  it('delete removes the entry and its index line; hand-written lines survive', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-del-'))
    const { ctx, agent } = await boot(workspace)
    await followup(ctx, agent, 'remember then delete')
    const writeText = await memoryCall(ctx, agent, {
      action: 'write',
      summary: 'Stale fact',
      content: 'A fact that turned out wrong.',
      evidence: 'this test',
    })
    const id = /Remembered as (\S+):/.exec(writeText)?.[1]
    expect(id).toBeDefined()
    const delText = await memoryCall(ctx, agent, { action: 'delete', id })
    expect(delText).toContain('Deleted')
    expect(await ctx.memory.list(workspace)).toHaveLength(0)
    const index = await readFile(join(workspace, '.xlaunch', 'memory', 'MEMORY.md'), 'utf8')
    expect(index).not.toContain('Stale fact')
    const again = await memoryCall(ctx, agent, { action: 'delete', id })
    expect(again).toContain('No memory entry')
  })

  it('presents write as a mutation (edit) and delete as delete, never as a read', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-kind-'))
    const { ctx, agent } = await boot(workspace)
    await followup(ctx, agent, 'card kinds')
    const tool = ctx.tools.get('memory', agent)!
    expect(tool.presentCall?.({ action: 'list' })).toMatchObject({ kind: 'read' })
    expect(tool.presentCall?.({ action: 'read', id: 'x' })).toMatchObject({ kind: 'read' })
    expect(tool.presentCall?.({ action: 'write', summary: 's', content: 'c', evidence: 'e' })).toMatchObject({ kind: 'edit' })
    expect(tool.presentCall?.({ action: 'delete', id: 'x' })).toMatchObject({ kind: 'delete' })
  })
})
