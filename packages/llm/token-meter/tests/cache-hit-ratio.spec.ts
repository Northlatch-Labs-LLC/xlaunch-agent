import { cacheHitRatio } from '../src/usage-projection.ts'
import { describe, expect, it } from 'vitest'

/**
 * The prompt-cache hit ratio: cache-read tokens over all input. Undefined
 * with no input — a ratio over zero requests is not a number.
 */
describe('cacheHitRatio', () => {
  it('is cache reads over all input', () => {
    expect(cacheHitRatio({ uncachedInputTokens: 300, outputTokens: 999, cacheReadTokens: 700, cacheWriteTokens: 5 })).toBeCloseTo(0.7)
  })

  it('is 0 when every input was uncached', () => {
    expect(cacheHitRatio({ uncachedInputTokens: 500, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(0)
  })

  it('is 1 when every input was cache-served', () => {
    expect(cacheHitRatio({ uncachedInputTokens: 0, outputTokens: 12, cacheReadTokens: 400, cacheWriteTokens: 0 })).toBe(1)
  })

  it('is undefined with no input at all', () => {
    expect(cacheHitRatio({ uncachedInputTokens: 0, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeUndefined()
  })
})
