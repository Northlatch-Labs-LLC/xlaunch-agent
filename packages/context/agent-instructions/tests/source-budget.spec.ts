/**
 * The aggregate source budget of one baseline batch. The per-file cap bounds a
 * single instruction file; a deep directory chain multiplies it, so the batch
 * as a whole may read only a fixed number of full-size sources.
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { loadBaselineInstructionSet, openSourceBudget } from '../src/files.ts'

const roots: string[] = []
afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true })
})

/** A chain of `depth` nested directories under a marked root, each holding one instruction file of `bytes` bytes. */
async function chain(depth: number, bytes: number): Promise<{ root: string; cwd: string; home: string }> {
  const base = await mkdtemp(join(tmpdir(), 'xlaunch-source-budget-'))
  roots.push(base)
  const home = join(base, 'home')
  const root = join(base, 'project')
  await mkdir(home, { recursive: true })
  await mkdir(join(root, '.git'), { recursive: true })
  let cwd = root
  for (let level = 0; level < depth; level += 1) {
    // Distinct content per level: identical files in different directories are
    // kept, but distinct bytes make the count unambiguous.
    await writeFile(join(cwd, 'AGENTS.md'), `${String(level).padStart(2, '0')}${'x'.repeat(bytes - 2)}`)
    if (level < depth - 1) {
      cwd = join(cwd, `d${String(level)}`)
      await mkdir(cwd)
    }
  }
  return { root, cwd, home }
}

describe('aggregate instruction source budget', () => {
  it('opens at eight per-file caps', () => {
    expect(openSourceBudget(100)).toEqual({ remaining: 800 })
  })

  it('reads every file while the batch fits, and stops reading once the budget is spent', async () => {
    const perFile = 100
    const options = (at: { root: string; cwd: string; home: string }) => ({
      cwd: at.cwd,
      xlaunchHome: at.home,
      projectRoot: at.root,
      projectRootMarkers: ['.git'],
      maxBytes: 1_000_000,
      maxSourceBytes: perFile,
      instructionFileCandidates: ['AGENTS.md'],
      localInstructionFileCandidates: [],
    })

    const fits = await chain(8, perFile)
    expect((await loadBaselineInstructionSet(options(fits)))?.included).toHaveLength(8)

    // Ten full-size files: the budget covers eight; the last two are treated as
    // sources that could not be read, not as a failure of the batch.
    const over = await chain(10, perFile)
    expect((await loadBaselineInstructionSet(options(over)))?.included).toHaveLength(8)
  })
})
