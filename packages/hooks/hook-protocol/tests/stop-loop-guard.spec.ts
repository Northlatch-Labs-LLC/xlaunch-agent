import { describe, expect, it } from 'vitest'
import { createStopLoopGuard, DEFAULT_MAX_STOP_CONTINUATIONS } from '../src/stop-loop-guard.ts'

describe('createStopLoopGuard', () => {
  it('defaults to DEFAULT_MAX_STOP_CONTINUATIONS and tracks active/cap state per owner', () => {
    expect(DEFAULT_MAX_STOP_CONTINUATIONS).toBe(3)
    const guard = createStopLoopGuard()
    const a = {}
    const b = {}

    expect(guard.isActive(a)).toBe(false)
    expect(guard.tryContinue(a)).toBe(true)
    expect(guard.isActive(a)).toBe(true)
    expect(guard.isActive(b)).toBe(false)

    expect(guard.tryContinue(a)).toBe(true)
    expect(guard.tryContinue(a)).toBe(true)
    expect(guard.tryContinue(a)).toBe(false)
    expect(guard.isActive(a)).toBe(true)

    guard.reset(a)
    expect(guard.isActive(a)).toBe(false)
    expect(guard.tryContinue(a)).toBe(true)
  })

  it('respects custom caps and rejects non-positive or non-integer limits', () => {
    const once = createStopLoopGuard(1)
    const owner = {}
    expect(once.tryContinue(owner)).toBe(true)
    expect(once.tryContinue(owner)).toBe(false)

    for (const bad of [0, -1, 1.5, Number.NaN]) {
      expect(() => createStopLoopGuard(bad)).toThrow(/maxStopContinuations/u)
    }
  })
})
