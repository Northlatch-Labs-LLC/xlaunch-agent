/**
 * Manifest and mock-script validation: the schema rejects bad manifests,
 * non-whitelisted check types, escaping paths, non-`node`/`git` command
 * heads, and non-integral budgets, and accepts the shipped golden-sample
 * task documents unchanged.
 */

import { describe, expect, it } from 'vitest'
import { TaskSchemaError, validateManifest, validateMockScript } from '../src/schema.ts'

const VALID_MANIFEST = {
  id: 'sample',
  batch: 0,
  category: 'file-edit',
  title: 'Sample task',
  prompt: 'Do the sample thing.',
  fixturesDir: 'fixtures',
  checks: [{ type: 'file_exists', path: 'a.txt' }],
  constraints: { maxSteps: 3 },
}

describe('validateManifest', () => {
  it('accepts a well-formed manifest', () => {
    const manifest = validateManifest(VALID_MANIFEST, 'test')
    expect(manifest.id).toBe('sample')
    expect(manifest.constraints.maxSteps).toBe(3)
  })

  it('rejects an unknown check type', () => {
    const bad = {
      ...VALID_MANIFEST,
      checks: [{ type: 'run_arbitrary_shell', command: 'rm -rf /' }],
    }
    expect(() => validateManifest(bad, 'test')).toThrow(TaskSchemaError)
  })

  it('rejects a command_exit check whose argv[0] is not whitelisted', () => {
    const bad = {
      ...VALID_MANIFEST,
      checks: [{ type: 'command_exit', argv: ['bash', '-c', 'echo hi'] }],
    }
    expect(() => validateManifest(bad, 'test')).toThrow(/argv\[0\] must be one of \["node","git"\]/)
  })

  it('rejects git command_exit checks that shell out through aliases', () => {
    const alias = { ...VALID_MANIFEST, checks: [{ type: 'command_exit', argv: ['git', '-c', 'alias.x=!rm -rf /', 'x'] }] }
    expect(() => validateManifest(alias, 'test')).toThrow(/defines a command alias/)
    const bang = { ...VALID_MANIFEST, checks: [{ type: 'command_exit', argv: ['git', '!sh'] }] }
    expect(() => validateManifest(bang, 'test')).toThrow(/starts with '!'|starts with "!"/u)
    const plain = { ...VALID_MANIFEST, checks: [{ type: 'command_exit', argv: ['git', '-c', 'user.name=Eval Bot', 'status'] }] }
    expect(() => validateManifest(plain, 'test')).not.toThrow()
  })

  it('rejects a check path that escapes the workspace', () => {
    expect(() => validateManifest({
      ...VALID_MANIFEST,
      checks: [{ type: 'file_contains', path: '../outside.txt', text: 'x' }],
    }, 'test')).toThrow(/stay inside the workspace/)
  })

  it('rejects an absolute check path', () => {
    expect(() => validateManifest({
      ...VALID_MANIFEST,
      checks: [{ type: 'file_exists', path: '/etc/passwd' }],
    }, 'test')).toThrow(/stay inside the workspace/)
  })

  it('rejects a missing id, a bad category, and an empty prompt', () => {
    const { id: _id, ...noId } = VALID_MANIFEST
    expect(() => validateManifest(noId, 'test')).toThrow()
    expect(() => validateManifest({ ...VALID_MANIFEST, category: 'deploy-to-prod' }, 'test')).toThrow()
    expect(() => validateManifest({ ...VALID_MANIFEST, prompt: '   ' }, 'test')).toThrow(/prompt must not be empty/)
  })

  it('rejects non-integral and sub-minimum budgets and batches', () => {
    expect(() => validateManifest({ ...VALID_MANIFEST, constraints: { maxSteps: 0 } }, 'test')).toThrow(/maxSteps/)
    expect(() => validateManifest({ ...VALID_MANIFEST, constraints: { maxSteps: 2.5 } }, 'test')).toThrow(/maxSteps/)
    expect(() => validateManifest({ ...VALID_MANIFEST, batch: -1 }, 'test')).toThrow(/batch/)
  })

  it('rejects an escaping fixturesDir', () => {
    expect(() => validateManifest({ ...VALID_MANIFEST, fixturesDir: '../fixtures' }, 'test')).toThrow(/fixturesDir/)
  })
})

describe('validateMockScript', () => {
  it('accepts write, delete, and whitelisted command actions', () => {
    const actions = validateMockScript([
      { type: 'write_file', path: 'a/b.txt', content: 'hi' },
      { type: 'command', argv: ['git', 'status', '--porcelain'] },
      { type: 'delete_file', path: 'a/b.txt' },
    ], 'test')
    expect(actions).toHaveLength(3)
  })

  it('rejects an unknown action type', () => {
    expect(() => validateMockScript([{ type: 'http_post', url: 'https://example.invalid' }], 'test')).toThrow()
  })

  it('rejects a command action whose argv[0] is not whitelisted', () => {
    expect(() => validateMockScript([{ type: 'command', argv: ['curl', 'https://example.invalid'] }], 'test')).toThrow(/node.*git/su)
  })

  it('rejects git command actions that shell out through aliases', () => {
    expect(() => validateMockScript(
      [{ type: 'command', argv: ['git', '-c', 'alias.clean=!wipe', 'clean'] }],
      'test',
    )).toThrow(/defines a command alias/)
  })

  it('rejects a write action that escapes the workspace', () => {
    expect(() => validateMockScript([{ type: 'write_file', path: '../escape.txt', content: 'x' }], 'test')).toThrow(/stay inside the workspace/)
  })
})
