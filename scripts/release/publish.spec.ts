/** What the publish step reads out of `npm view` when checking registry state. */

import { describe, expect, it } from 'vitest'
import { integrityFromViewOutput } from './publish.ts'

describe('registry integrity answers', () => {
  it('reads the one-element array npm answers an exact-version selector with', () => {
    expect(integrityFromViewOutput('["sha512-AAA="]')).toBe('sha512-AAA=')
  })

  it('reads a bare string answer', () => {
    expect(integrityFromViewOutput('"sha512-AAA="')).toBe('sha512-AAA=')
  })

  it('answers undefined for anything without exactly one integrity value', () => {
    expect(integrityFromViewOutput('[]')).toBeUndefined()
    expect(integrityFromViewOutput('null')).toBeUndefined()
    expect(integrityFromViewOutput('["sha512-A=","sha512-B="]')).toBeUndefined()
    expect(integrityFromViewOutput('[["sha512-A="]]')).toBeUndefined()
  })
})
