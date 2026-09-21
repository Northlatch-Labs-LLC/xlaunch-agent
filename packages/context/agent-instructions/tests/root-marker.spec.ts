/**
 * Project-root discovery under a filesystem provider that cannot always look.
 * A probe that failed is not a marker that is absent: walking on past it could
 * adopt an ancestor project's root, and with it that project's instructions.
 */

import { describe, expect, it } from 'vitest'
import type { FileSystem } from '@xlaunch/fs'
import { findProjectRoot } from '../src/files.ts'

/** A provider over a fixed set of existing paths; `failing` paths throw on stat. */
function provider(existing: readonly string[], failing: readonly string[] = []): FileSystem {
  return {
    resolve: (path: string) => Promise.resolve(path),
    stat: (path: string) => {
      if (failing.includes(path)) return Promise.reject(new Error(`provider unavailable: ${path}`))
      return Promise.resolve(existing.includes(path) ? { type: 'directory' } : undefined)
    },
  } as unknown as FileSystem
}

describe('findProjectRoot with a filesystem provider', () => {
  const cwd = '/outer/inner/work'

  it('walks up to the first directory that holds a marker', async () => {
    expect(await findProjectRoot(cwd, ['.git'], provider(['/outer/inner/.git']))).toBe('/outer/inner')
  })

  it('returns the working directory when no marker exists anywhere', async () => {
    expect(await findProjectRoot(cwd, ['.git'], provider([]))).toBe(cwd)
  })

  it('stops at a directory it could not probe instead of adopting an ancestor project', async () => {
    // The ancestor has a marker, but the look at /outer/inner failed: the walk
    // must not continue past it and return /outer.
    const fileSystem = provider(['/outer/.git'], ['/outer/inner/.git'])
    expect(await findProjectRoot(cwd, ['.git'], fileSystem)).toBe(cwd)
  })

  it('still finds a marker below the directory that fails', async () => {
    const fileSystem = provider(['/outer/inner/work/.git'], ['/outer/inner/.git'])
    expect(await findProjectRoot(cwd, ['.git'], fileSystem)).toBe(cwd)
  })
})
