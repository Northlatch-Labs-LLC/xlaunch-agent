// @vitest-environment jsdom
import { Context } from '@xlaunch/cordis'
import { ToolCallId } from '@xlaunch/llm'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Agent } from '@xlaunch/agent'
import { LocalFileSystem } from '@xlaunch/fs-local'
import SystemPrompt from '@xlaunch/system-prompt'
import ToolRuntime from '@xlaunch/tools'
import * as RepoMap from '@xlaunch/tool-repo-map'

/**
 * The workspace map: deterministic (same tree → same bytes), budget-capped
 * on the completed value, noise-filtered, and subdirectory-narrowable. The
 * output is orientation-only and projects no durable prompt content — the
 * model calls the tool; nothing injects.
 */

let workspace: string | undefined

afterEach(async () => {
  if (workspace !== undefined) await rm(workspace, { recursive: true, force: true })
  workspace = undefined
})

async function seed(layout: Record<string, string>): Promise<string> {
  workspace = await mkdtemp(join(tmpdir(), 'xlaunch-repo-map-'))
  for (const [rel, body] of Object.entries(layout)) {
    const full = join(workspace, rel)
    await mkdir(full.slice(0, full.lastIndexOf('/')), { recursive: true })
    await writeFile(full, body, 'utf8')
  }
  return workspace
}

async function mapWith(agent: Agent, ctx: Context, args: Record<string, unknown> = {}): Promise<string> {
  const result = await ctx.tools.execute({
    signal: new AbortController().signal,
    callId: ToolCallId(`map-${String(Math.floor(Math.random() * 1e9))}`),
    name: 'repo_map',
    arguments: args,
    agent,
  })
  return result.content.map(block => block.type === 'text' ? block.text : '').join('')
}

/** Minimal composition: real local fs + the map tool, agent stub for cwd. */
async function boot(cwd: string): Promise<{ ctx: Context; agent: Agent }> {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(LocalFileSystem)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(RepoMap)
  const agent = { session: { header: { cwd } } } as unknown as Agent
  return { ctx, agent }
}

describe('repo_map', () => {
  it('renders a deterministic sorted tree; same tree, same bytes', async () => {
    const ws = await seed({
      'b-file.ts': 'export const b = 1\n',
      'a-dir/a-file.ts': 'export const a = 1\n',
      'a-dir/z-dir/deep.py': 'x = 1\n',
      'z-dir/nested.md': '# n\n',
    })
    const { ctx, agent } = await boot(ws)
    const first = await mapWith(agent, ctx)
    const second = await mapWith(agent, ctx)
    expect(first).toBe(second)
    expect(first.indexOf('a-dir/')).toBeLessThan(first.indexOf('b-file.ts'))
    expect(first).toContain('a-file.ts')
    expect(first).toContain('deep.py')
  })

  it('filters noise directories and non-code extensions', async () => {
    const ws = await seed({
      'src/real.ts': 'export const x = 1\n',
      'node_modules/pkg/index.js': 'void 0\n',
      'dist/out.js': 'void 0\n',
      'notes.txt': 'plain text\n',
      'binary.xyz': 'unknown\n',
    })
    const { ctx, agent } = await boot(ws)
    const map = await mapWith(agent, ctx)
    expect(map).toContain('real.ts')
    expect(map).not.toContain('node_modules')
    expect(map).not.toContain('dist')
    expect(map).not.toContain('notes.txt')
    expect(map).not.toContain('binary.xyz')
  })

  it('enforces the byte budget on the completed value and says it truncated', async () => {
    const layout: Record<string, string> = {}
    for (let i = 0; i < 200; i += 1) layout[`pkg${String(i).padStart(3, '0')}/mod-${String(i)}.ts`] = 'export {}\n'
    const ws = await seed(layout)
    const { agent } = await boot(ws)
    // Tiny budget forces truncation on a 200-package tree.
    const ctx2 = new Context()
    await ctx2.plugin(SystemPrompt)
    await ctx2.plugin(LocalFileSystem)
    await ctx2.plugin(ToolRuntime)
    await ctx2.plugin(RepoMap, { maxBytes: 600 })
    const result = await ctx2.tools.execute({
      signal: new AbortController().signal,
      callId: ToolCallId('map-budget'),
      name: 'repo_map',
      arguments: {},
      agent,
    })
    const text = result.content.map(block => block.type === 'text' ? block.text : '').join('')
    expect(text.length).toBeLessThan(900)
    expect(text).toContain('truncated')
  })

  it('narrows with subdirectory', async () => {
    const ws = await seed({
      'top-level.ts': 'export {}\n',
      'packages/only-this/mod.ts': 'export {}\n',
      'packages/other/mod.ts': 'export {}\n',
    })
    const { ctx, agent } = await boot(ws)
    const map = await mapWith(agent, ctx, { subdirectory: 'packages/only-this' })
    expect(map).toContain('mod.ts')
    expect(map).not.toContain('top-level.ts')
  })
})
