import { Context } from '@xlaunch/cordis'
import MemoryService from '@xlaunch/memory'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Context as CordisContext } from '@xlaunch/cordis'

/**
 * The README, the JSDoc on parseIndex, and commit 1121649e all promise that
 * hand-written content in MEMORY.md survives a model write. Before the fix,
 * write() rebuilt the index from a hardcoded header and silently dropped every
 * non-entry line — the operator's own notes, erased by the next `memory write`.
 * These specs pin the contract on the REAL service through the REAL Context.
 */

let workspace: string | undefined

afterEach(async () => {
  if (workspace !== undefined) await rm(workspace, { recursive: true, force: true })
  workspace = undefined
})

async function boot(): Promise<{ ctx: CordisContext; memory: MemoryService }> {
  const ctx = new Context()
  await ctx.plugin(MemoryService)
  return { ctx, memory: ctx.memory }
}

const HUMAN_HEADER = '# My notes — written by a person, not the agent'
const HUMAN_PROSE_BEFORE = 'Some free-form note a person left above the list.'
const HUMAN_PROSE_AFTER = 'Trailing prose after the list.'

async function seedIndex(dir: string): Promise<void> {
  await mkdir(join(dir, '.xlaunch', 'memory', 'entries'), { recursive: true })
  await writeFile(join(dir, '.xlaunch', 'memory', 'entries', 'aaaaaaaa.md'), 'pre-existing body', 'utf8')
  await writeFile(
    join(dir, '.xlaunch', 'memory', 'MEMORY.md'),
    [
      HUMAN_HEADER,
      '',
      HUMAN_PROSE_BEFORE,
      '',
      '- [Pre-existing entry](entries/aaaaaaaa.md) 2026-11-01T00:00:00.000Z session-pre',
      HUMAN_PROSE_AFTER,
      '',
    ].join('\n'),
    'utf8',
  )
}

describe('@xlaunch/memory index preservation', () => {
  it('keeps a hand-written header, prose lines, and existing entries across a model write', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-'))
    await seedIndex(workspace)
    const { memory } = await boot()

    await memory.write(workspace, { summary: 'new entry', content: 'new body', sourceSession: 's-new' })

    const index = await readFile(join(workspace, '.xlaunch', 'memory', 'MEMORY.md'), 'utf8')
    expect(index).toContain(HUMAN_HEADER)
    expect(index).toContain(HUMAN_PROSE_BEFORE)
    expect(index).toContain(HUMAN_PROSE_AFTER)
    expect(index).toContain('- [Pre-existing entry](entries/aaaaaaaa.md)')
    expect(index).toContain('- [new entry](entries/')
    // Only ONE header survives: the human's, not a second hardcoded one.
    expect(index.match(/^# /gm)?.length).toBe(1)
  })

  it('lists exactly the parseable entries and ignores foreign lines', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'xlaunch-memory-'))
    await seedIndex(workspace)
    const { memory } = await boot()
    const entries = await memory.list(workspace)
    expect(entries.map(e => e.summary)).toEqual(['Pre-existing entry'])
  })
})
