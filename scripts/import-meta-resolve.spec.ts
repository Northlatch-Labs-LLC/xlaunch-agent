import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Guard for `importMetaResolvePlugin` (vitest.shared.ts). Vite's module runner
 * installs an `import.meta.resolve` that throws, which made every module that
 * resolves a dependency at top level unloadable under test (~170 failures
 * across 7 packages). This spec is a VERBATIM caller — the plugin rewrites the
 * exact textual expression, so a cast or alias would not prove anything.
 */
describe('import.meta.resolve under the vitest module runner', () => {
  it('resolves a package entry to a file: URL a caller can wrap in new URL()', () => {
    const resolved = import.meta.resolve('vitest/package.json')
    expect(resolved.startsWith('file://')).toBe(true)
    expect(() => new URL('.', resolved)).not.toThrow()
    expect(fileURLToPath(resolved).split(/[\\/]+/).join('/').endsWith('/vitest/package.json')).toBe(true)
  })

  it('honours the two-argument parent form', () => {
    const resolved = import.meta.resolve('vitest/package.json', import.meta.url)
    expect(resolved.startsWith('file://')).toBe(true)
  })
})
