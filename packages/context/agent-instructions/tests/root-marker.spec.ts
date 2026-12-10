/**
 * Project-root discovery under a filesystem provider that cannot always look.
 * A probe that failed is not a marker that is absent: walking on past it could
 * adopt an ancestor project's root, and with it that project's instructions.
 *
 * Paths are built with node:path so the fixtures and expectations hold on
 * every host: `findProjectRoot` walks with `dirname`/`join`, which emit
 * native separators (drive letters on Windows), and the walk stops at the
 * platform root.
 */

import { dirname, join, resolve, sep } from 'node:path'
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
  const work = resolve('/outer/inner/work')
  const inner = dirname(work)
  const outer = dirname(inner)

  it('walks up to the first directory that holds a marker', async () => {
    expect(await findProjectRoot(work, ['.git'], provider([join(inner, '.git')]))).toBe(inner)
  })

  it('returns the working directory when no marker exists anywhere', async () => {
    expect(await findProjectRoot(work, ['.git'], provider([]))).toBe(work)
  })

  it('stops at a directory it could not probe instead of adopting an ancestor project', async () => {
    // The ancestor has a marker, but the look at the parent failed: the walk
    // must not continue past it and adopt the grandparent's project.
    const fileSystem = provider([join(outer, '.git')], [join(inner, '.git')])
    expect(await findProjectRoot(work, ['.git'], fileSystem)).toBe(work)
  })

  it('still finds a marker below the directory that fails', async () => {
    const fileSystem = provider([join(work, '.git')], [join(inner, '.git')])
    expect(await findProjectRoot(work, ['.git'], fileSystem)).toBe(work)
  })

  it('ports: expectations resolve against the platform root', () => {
    // Guards the fixture's own portability assumptions: resolve() of an
    // absolute-shaped path stays absolute per host, and sep is native.
    expect(resolve('/outer')).toContain(sep === '\\' ? ':' : sep)
  })
})
