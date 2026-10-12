/** What the publish step reads out of `npm view` when checking registry state. */

import { describe, expect, it } from 'vitest'
import { hardFamilyDependencies, integrityFromViewOutput, isDuplicateVersionFailure, stateFromPackumentBody } from './publish.ts'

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

describe('duplicate-version publish rejections', () => {
  const rejection = (version: string): string =>
    'npm error 403 Forbidden - PUT https://registry.npmjs.org/@xlaunch%2fhook-protocol'
    + ` - You cannot publish over the previously published versions: ${version}.`

  it('accepts the rejection that quotes the version being published', () => {
    expect(isDuplicateVersionFailure(`${rejection('0.2.0-beta.1')}\nnpm error code E403`, '0.2.0-beta.1')).toBe(true)
  })

  it('rejects a rejection quoting a different version', () => {
    expect(isDuplicateVersionFailure(rejection('0.2.0-beta.1'), '0.2.0-beta.2')).toBe(false)
  })

  it('rejects every other 403 shape, which never quotes a version', () => {
    const forbidden = 'npm error 403 Forbidden - PUT https://registry.npmjs.org/@xlaunch%2fhook-protocol'
      + ' - You do not have permission to publish "@xlaunch/hook-protocol".'
    expect(isDuplicateVersionFailure(forbidden, '0.2.0-beta.1')).toBe(false)
    expect(isDuplicateVersionFailure('npm error code EOTP', '0.2.0-beta.1')).toBe(false)
    expect(isDuplicateVersionFailure('npm error code E409 Failed to save packument', '0.2.0-beta.1')).toBe(false)
  })
})

describe('origin packument state answers', () => {
  it('reads the version integrity out of the versions map', () => {
    expect(stateFromPackumentBody('{"versions":{"0.2.0-beta.1":{"dist":{"integrity":"sha512-A="}}}}', '0.2.0-beta.1'))
      .toEqual({ kind: 'present', integrity: 'sha512-A=' })
  })

  it('answers absent for a version the packument does not name', () => {
    expect(stateFromPackumentBody('{"versions":{}}', '0.2.0-beta.1')).toEqual({ kind: 'absent' })
    expect(stateFromPackumentBody('{}', '0.2.0-beta.1')).toEqual({ kind: 'absent' })
  })

  it('fails a version the packument names without an integrity', () => {
    expect(() => stateFromPackumentBody('{"versions":{"0.2.0-beta.1":{"dist":{}}}}', '0.2.0-beta.1')).toThrow()
  })
})

describe('in-family dependency gating', () => {
  const family = new Set(['@xlaunch/a', '@xlaunch/b', '@xlaunch/c'])

  it('keeps dependencies and peer dependencies, drops optionals and outsiders', () => {
    expect(hardFamilyDependencies({
      dependencies: { '@xlaunch/a': '1', 'react': '18' },
      peerDependencies: { '@xlaunch/b': '1' },
    }, family)).toEqual(['@xlaunch/a', '@xlaunch/b'])
    expect(hardFamilyDependencies({ optionalDependencies: { '@xlaunch/c': '1' } }, family)).toEqual([])
  })

  it('answers empty for a member with no declared dependencies', () => {
    expect(hardFamilyDependencies({}, family)).toEqual([])
  })
})
