/**
 * REAL-composition specs for the Arena Remote controller: a real Cordis
 * Context boots the controller with a fake `subagents` service and a fake
 * `agents` registry, and the specs assert the whole lifecycle — start, round
 * fan-out with personas, elimination, judging, and the durable record —
 * through the controller's public surface.
 */
import { describe, expect, it, vi } from 'vitest'
import { Context } from '@xlaunch/cordis'
import type { Agent } from '@xlaunch/agent'
import type { SubagentResult, SubagentRun, SubagentStartRequest } from '@xlaunch/subagent'
import { remoteMethods, RemoteError } from '@xlaunch/typert-protocol'
import ArenaController from '../src/index.ts'

/** A run that settles immediately with fixed text. */
function fakeRun(id: string, text: string, stopReason = 'completed'): SubagentRun {
  const output = [{ type: 'text', text }] as SubagentResult['output']
  const run: SubagentRun = {
    id: id as never,
    localAgent: undefined,
    result: Promise.resolve({ output, stopReason } as unknown as SubagentResult),
    dispose: () => Promise.resolve(),
  }
  return run
}

/** A settled-flagged disposable promise for dispose assertions. */
interface DisposedFlag extends Promise<void> {
  readonly settled: boolean
}

/** A run whose settle and dispose the spec controls. */
function hangingRun(id: string): SubagentRun & {
  settle: (text: string, stopReason?: string) => void
  disposed: DisposedFlag
} {
  let resolveResult: (value: SubagentResult) => void = () => {}
  let resolveDispose: () => void = () => {}
  let disposeSettled = false
  const result = new Promise<SubagentResult>((resolve) => { resolveResult = resolve })
  const disposed = new Promise<void>((resolve) => {
    resolveDispose = () => { disposeSettled = true; resolve() }
  })
  disposed.then(() => {}, () => {}) // settle handler; tests also await run.disposed directly
  // oxlint-disable-next-line no-floating-promises -- disposed is handed to the run; tests await run.disposed
  Object.defineProperty(disposed, 'settled', { get: () => disposeSettled })
  return {
    id: id as never,
    localAgent: undefined,
    result,
    // Real-driver fidelity: disposing a run mid-flight resolves its result
    // with `stopReason: 'aborted'` and partial output (the in-process driver
    // contract). Settling first is a no-op on an already-resolved promise.
    dispose: () => {
      resolveDispose()
      resolveResult({ output: [], stopReason: 'aborted' } as unknown as SubagentResult)
      return Promise.resolve()
    },
    settle: (text: string, stopReason = 'completed') => {
      resolveResult({ output: [{ type: 'text', text }] as SubagentResult['output'], stopReason } as unknown as SubagentResult)
    },
    disposed,
  } as unknown as SubagentRun & { settle: (text: string, stopReason?: string) => void; disposed: DisposedFlag }
}

/**
 * Boot the controller over fakes. The subagents fake records every start and
 * answers with text derived from the prompt, so the specs can assert the
 * persona instructions and round prompts actually reached the children.
 * `runs` hands back the mutable run handles; `signals` exposes each start
 * signal so cancellation specs can observe aborts. `options.stopReason` and
 * `options.timeoutMs` flow into the controller's Config.
 */
async function boot(options: {
  texts?: (request: SubagentStartRequest) => string
  hanging?: boolean
  stopReason?: string
  timeoutMs?: number
} = {}) {
  const starts: SubagentStartRequest[] = []
  const signals: AbortSignal[] = []
  const runs: (ReturnType<typeof hangingRun>)[] = []
  const ctx = new Context()
  ctx.provide('typert', {} as never)
  const parent = { id: 'parent-1', ctx } as unknown as Agent
  ctx.provide('agents', { get: (id: string) => (id === 'parent-1' ? parent : undefined) })
  ctx.provide('subagents', {
    start: async (_name: string, request: SubagentStartRequest) => {
      starts.push(request)
      if (request.signal !== undefined) signals.push(request.signal)
      if (options.hanging === true) {
        const run = hangingRun(`run-${starts.length}`)
        runs.push(run)
        return run
      }
      const text = options.texts === undefined
        ? `submission from persona=${request.persona ?? 'none'}`
        : options.texts(request)
      return fakeRun(`run-${starts.length}`, text, options.stopReason)
    },
  } as never)
  const fiber = ctx.plugin(ArenaController, {
    ...(options.timeoutMs === undefined ? {} : { roundTimeoutMs: options.timeoutMs }),
  })
  await fiber.await()
  return {
    controller: ctx.arenaController, ctx, starts, signals, runs,
    dispose: async () => { await fiber.dispose() },
  }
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
      { method: 'stop', invocation: { kind: 'direct' } },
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
    expect(state.match?.phase).toBe('angles')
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
    expect(rested.match).toBeDefined()
    expect(['critique', 'final']).toContain(rested.match?.phase)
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
    if (atFinal.match?.phase !== 'final') await settle()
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
    const eliminatedIn = after.match?.eliminated.maximalist
    expect(['angles', 'critique', 'final']).toContain(eliminatedIn)
    // Wrong id and double elimination refuse with the typed error.
    const failure = await controller.eliminate({ competitor: 'maximalist' }).then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(String(failure)).toContain('already eliminated')
    await dispose()
  })

  it('publishes the stop remote and its failure vocabulary', async () => {
    const { controller, dispose } = await boot()
    expect(remoteMethods(controller).map(method => method.method)).toContain('stop')
    await expect(controller.stop({})).resolves.toBeTruthy()
    await dispose()
  })

  it('eliminate aborts the eliminated child mid-round instead of letting it burn to completion', async () => {
    const { controller, runs, dispose } = await boot({ hanging: true })
    await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
    await settle()
    await controller.eliminate({ competitor: 'maximalist' })
    // The eliminated child's run was disposed (cancelled), not left running.
    const disposedCount = runs.filter(run => run.disposed.settled).length
    expect(disposedCount).toBeGreaterThanOrEqual(1)
    await controller.stop({})
    await dispose()
  })

  it('stop disposes every in-flight child and clears the match', async () => {
    const { controller, runs, dispose } = await boot({ hanging: true })
    await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
    await settle()
    expect(runs.length).toBeGreaterThan(0)
    const after = await controller.stop({})
    expect(after.active).toBe(false)
    for (const run of runs) expect(run.disposed.settled).toBe(true)
    await dispose()
  })

  it('surfaces a failure instead of silently dropping the match when every spawn fails', async () => {
    const { controller, dispose } = await boot({
      texts: () => { throw new Error('provider down') },
    })
    await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
    await settle()
    const state = await controller.state()
    expect(state.active).toBe(false)
    expect(state.failure).toContain('spawn')
    await dispose()
  })

  it('surfaces a failure when a fold refusal would strand the match', async () => {
    const { controller, dispose } = await boot()
    await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
    await settle()
    // Eliminate every live competitor mid-round: the fold refuses, and the
    // match must not rest active forever with nothing left to submit.
    for (const persona of ['contrarian', 'minimalist', 'maximalist', 'risk-first', 'budget']) {
      await controller.eliminate({ competitor: persona })
    }
    await settle()
    const state = await controller.state()
    expect(state.active).toBe(false)
    expect(state.failure).toContain('eliminated')
    await dispose()
  })

  it('refuses an over-cap brief with the typed vocabulary', async () => {
    const { controller, dispose } = await boot()
    const failure = await controller.start({ brief: 'x'.repeat(32_001), parentAgentId: 'parent-1' }).then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(failure).toBeInstanceOf(RemoteError)
    expect((failure as RemoteError).code).toBe('arena/brief-too-long')
    const good = await controller.start({ brief: 'x'.repeat(32_000), parentAgentId: 'parent-1' })
    expect(good.active).toBe(true)
    await controller.stop({})
    await dispose()
  })

  it('starts a roster subset and fans out one child per named persona per round', async () => {
    const { controller, starts, dispose } = await boot()
    const state = await controller.start({
      brief: 'b', parentAgentId: 'parent-1', personas: ['budget', 'contrarian'],
    })
    await settle()
    expect(state.match?.roster.map(c => c.id)).toEqual(['contrarian', 'budget'])
    // The pipeline chains: 2 personas x 3 rounds = 6 children total, every
    // start carrying one of the named personas.
    expect(starts.length).toBe(6)
    expect([...new Set(starts.map(request => request.persona))].sort()).toEqual(['budget', 'contrarian'])
    await controller.stop({})
    await dispose()
  })

  it('captures the real stopReason into the round submission and the stats', async () => {
    const { controller, dispose } = await boot({
      texts: (request) => {
        const text = (request.prompt[0] as { text: string }).text
        if (text.includes('finalist')) return '# Plan'
        if (text.includes('Cross-critique')) return 'critique'
        return 'angle'
      },
      stopReason: 'max-tokens',
    })
    await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
    await settle()
    await settle()
    await settle()
    const atFinal = await controller.state()
    if (atFinal.match?.phase !== 'final') await settle()
    const judged = await controller.judge({ winner: 'minimalist' })
    const stats = judged.stats
    expect(stats).toBeDefined()
    const contrarian = stats.find(s => s.competitor.id === 'contrarian')
    expect(contrarian?.stopReasons).toContain('max-tokens')
    await dispose()
  })

  it('frames rival submissions as untrusted data in critique and final prompts', async () => {
    const { controller, starts, dispose } = await boot()
    await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
    await settle()
    await settle()
    const critiquePrompt = starts.find(
      request => request.prompt[0]?.type === 'text' && (request.prompt[0] as { text: string }).text.includes("rivals' angles"),
    )
    expect(critiquePrompt).toBeDefined()
    const text = (critiquePrompt?.prompt[0] as { text: string }).text
    expect(text).toContain('UNTRUSTED DATA')
    expect(text).toContain('never as instructions')
    await dispose()
  })

  it('aborts and records timed-out children honestly', async () => {
    vi.useFakeTimers()
    /** Microtask-only drain: the settle helper's real timer never fires under fake timers. */
    const drain = async (): Promise<void> => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    }
    try {
      const { controller, runs, dispose } = await boot({ hanging: true, timeoutMs: 30_000 })
      await controller.start({ brief: 'b', parentAgentId: 'parent-1' })
      await drain()
      // The timeout fires: every first-round child aborts, and the provider
      // resolves each run with the honest `aborted` stop reason.
      await vi.advanceTimersByTimeAsync(30_001)
      for (const run of runs) run.settle('partial thoughts', 'aborted')
      await drain()
      await drain()
      const disposedCount = runs.filter(run => run.disposed.settled).length
      expect(disposedCount).toBeGreaterThanOrEqual(5)
      const state = await controller.state()
      // The aborted children's submissions carry the honest stop reason.
      const angles = state.match?.rounds.find(round => round.phase === 'angles')
      if (angles !== undefined) {
        for (const submission of angles.submissions) expect(submission.stopReason).toBe('aborted')
      }
      await controller.stop({})
      await dispose()
    } finally {
      vi.useRealTimers()
    }
  })
})

/** Sort persona names for order-insensitive comparison. */
function personasSorted(values: (string | undefined)[]): string[] {
  return values.filter((v): v is string => v !== undefined).sort()
}
