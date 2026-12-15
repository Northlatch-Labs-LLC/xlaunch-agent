import { describe, expect, it, vi } from 'vitest'
import { createSessionStartGate, haltAgentIfRequested, type MergedHookOutcome } from '../src/index.ts'

describe('createSessionStartGate', () => {
  it('holds waitFor until tracked SessionStart work settles and prunes afterward', async () => {
    const gate = createSessionStartGate()
    let release!: () => void
    const deferred = new Promise<void>((resolve) => { release = resolve })
    gate.track('sess-1', deferred)

    let unblocked = false
    const waiting = gate.waitFor('sess-1').then(() => { unblocked = true })
    await Promise.resolve()
    expect(unblocked).toBe(false)

    release()
    await waiting
    expect(unblocked).toBe(true)

    // Subsequent turns for the same session resolve immediately.
    await gate.waitFor('sess-1')
  })

  it('wakes waitFor immediately on abort without waiting on hung SessionStart work', async () => {
    const gate = createSessionStartGate()
    gate.track('sess-hang', new Promise<void>(() => {}))
    const controller = new AbortController()
    const waiting = gate.waitFor('sess-hang', controller.signal)
    controller.abort()
    await expect(waiting).resolves.toEqual([])
    gate.clear('sess-hang')
  })
})

describe('haltAgentIfRequested', () => {
  const baseOutcome: MergedHookOutcome = {
    decision: 'none',
    additionalContext: [],
    systemMessages: [],
    stop: false,
  }

  it('returns undefined without cancelling when merged.stop is false', () => {
    const cancel = vi.fn()
    expect(haltAgentIfRequested({ cancel }, baseOutcome, 'PreToolUse')).toBeUndefined()
    expect(cancel).not.toHaveBeenCalled()
  })

  it('cancels the agent with a hook cause when merged.stop is true', () => {
    const cancel = vi.fn()
    const reason = haltAgentIfRequested(
      { cancel },
      { ...baseOutcome, stop: true, stopReason: 'policy halt' },
      'PreToolUse',
    )
    expect(reason).toBe('policy halt')
    expect(cancel).toHaveBeenCalledWith({ kind: 'hook', reason: 'policy halt' })
  })
})
