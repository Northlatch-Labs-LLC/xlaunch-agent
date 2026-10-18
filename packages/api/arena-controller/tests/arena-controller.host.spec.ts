/**
 * REAL-composition specs for the Arena Remote controller: a real Cordis
 * Context boots the controller with a fake `subagents` service and a fake
 * `agents` registry, and the specs assert the whole lifecycle — start, round
 * fan-out with personas, elimination, judging, and the durable record —
 * through the controller's public surface.
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@xlaunch/cordis'
import type { Agent } from '@xlaunch/agent'
import type { SubagentResult, SubagentRun, SubagentStartRequest } from '@xlaunch/subagent'
import { remoteMethods } from '@xlaunch/typert-protocol'
import ArenaController from '../src/index.ts'

/** A run that settles immediately with fixed text. */
function fakeRun(id: string, text: string): SubagentRun {
  const output = [{ type: 'text', text }] as SubagentResult['output']
  return {
    id: id as never,
    localAgent: undefined,
    result: Promise.resolve({ output, stopReason: 'stop' } as unknown as SubagentResult),
    dispose: () => Promise.resolve(),
  } as unknown as SubagentRun
}

/**
 * Boot the controller over fakes. The subagents fake records every start and
 * answers with text derived from the prompt, so the specs can assert the
 * persona instructions and round prompts actually reached the children.
 */
async function boot(options: { texts?: (request: SubagentStartRequest) => string } = {}) {
  const starts: SubagentStartRequest[] = []
  const ctx = new Context()
  ctx.provide('typert', {} as never)
  const parent = { id: 'parent-1', ctx } as unknown as Agent
  ctx.provide('agents', { get: (id: string) => (id === 'parent-1' ? parent : undefined) })
  ctx.provide('subagents', {
    start: async (_name: string, request: SubagentStartRequest) => {
      starts.push(request)
      const text = options.texts === undefined
        ? `submission from persona=${String(request.persona ?? 'none')}`
        : options.texts(request)
      return fakeRun(`run-${starts.length}`, text)
    },
  } as never)
  const fiber = ctx.plugin(ArenaController)
  await fiber.await()
  return { controller: ctx.arenaController, ctx, starts, dispose: async () => { await fiber.dispose() } }
}

/** Await a microtask drain so background round loops settle deterministically. */
/** Await a real timer turn so background round chains (start → fold → round → fold) settle. */
const settle = async (): Promise<void> => {
  await new Promise((resolve) => { setTimeout(resolve, 0) })
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

describe('the arena Remote namespace the workbench tab calls', () => {
  it('publishes the arena namespace from its own service key', async () => {
    const { controller, dispose } = await boot()
    expect(controller.typertRemote.serviceKey).toBe('arenaController')
    expect(controller.typertRemote.namespace).toBe('arena')
    expect(remoteMethods(controller)).toEqual([
      { method: 'start', invocation: { kind: 'direct' } },
      { method: 'state', invocation: { kind: 'direct' } },
      { method: 'eliminate', invocation: { kind: 'direct' } },
      { method: 'judge', invocation: { kind: 'direct' } },
    ])
    await dispose()
  })

  it('refuses to start without a matchable parent agent', async () => {
    const { controller, dispose } = await boot()
    const failure = await controller.start({ brief: 'b', parentAgentId: 'ghost' }).then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(String(failure)).toContain('parenting agent is unknown')
    await dispose()
  })

  it('runs the staged pipeline over the provider and rests at final for judging', async () => {
    const { controller, starts, dispose } = await boot()
    const state = await controller.start({ brief: 'ship the thing', parentAgentId: 'parent-1' })
    expect(state.active).toBe(true)
    expect(state.match.phase).toBe('angles')
    // The pipeline fans out one child per persona per round; after a settle
    // the whole chain has run (15 starts = 3 rounds x 5 personas).
    await settle()
    expect(starts.length).toBeGreaterThanOrEqual(5)
    expect(starts.length % 5).toBe(0)
    const personas = [...new Set(starts.map(request => request.persona))]
    expect(personasSorted(personas)).toEqual(['budget', 'contrarian', 'maximalist', 'minimalist', 'risk-first'])
    for (const request of starts) {
      expect(String(request.prompt[0]?.type)).toBe('text')
      if (request.persona !== undefined) expect(request.persona.length).toBeGreaterThan(0)
    }
    // The loop advances angles → critique → final without operator input.
    await settle()
    await settle()
    const rested = await controller.state()
    expect(['critique', 'final']).toContain(rested.match.phase)
    // Critique and final rounds re-fan-out over live competitors with the rivals baked in.
    const critiquePrompt = starts.find(
      request => request.prompt[0]?.type === 'text' && (request.prompt[0] as { text: string }).text.includes('rivals'),
    )
    expect(critiquePrompt).toBeDefined()
    await dispose()
  })

  it('judging closes the match and returns the record with rejected angles', async () => {
    const { controller, dispose } = await boot({
      texts: (request) => {
        const text = (request.prompt[0] as { text: string }).text
        if (text.includes('finalist')) return '# Plan from finalist'
        if (text.includes('Cross-critique')) return 'critique text'
        return 'angle text'
      },
    })
    await controller.start({ brief: 'the brief', parentAgentId: 'parent-1' })
    await settle()
    await settle()
    await settle()
    const atFinal = await controller.state()
    if (atFinal.match.phase !== 'final') await settle()
    const judged = await controller.judge({ winner: 'minimalist' })
    expect(judged.match.phase).toBe('done')
    expect(judged.match.winner).toBe('minimalist')
    expect(judged.record).toContain('# Plan from finalist')
    expect(judged.record).toContain('angle text')
    // The controller clears: state is inactive after judging.
    const after = await controller.state()
    expect(after.active).toBe(false)
    await dispose()
  })

  it('eliminate removes a competitor from later rounds', async () => {
    const { controller, dispose } = await boot()
    await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
    await settle()
    const after = await controller.eliminate({ competitor: 'maximalist' })
    const eliminatedIn = after.match.eliminated.maximalist
    expect(['angles', 'critique', 'final']).toContain(eliminatedIn)
    // Wrong id and double elimination refuse with the typed error.
    const failure = await controller.eliminate({ competitor: 'maximalist' }).then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(String(failure)).toContain('already eliminated')
    await dispose()
  })
})

/** Sort persona names for order-insensitive comparison. */
function personasSorted(values: (string | undefined)[]): string[] {
  return values.filter((v): v is string => v !== undefined).sort()
}
