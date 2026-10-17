import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { verifyPrefixStability } from './verify-prefix-stability.ts'

/**
 * The prefix-stability lint: a seeded to-the-second timestamp in
 * prompt-shaped text fails; clean prompt text passes; the justification
 * marker opts a line out; non-prompt lines and non-scanned roots are
 * ignored. Every case builds its own temp tree — the corpus guard never
 * runs against the real repository sources.
 */

let root: string | undefined

afterEach(async () => {
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

/** Write one prompt-shaping source file into a scanned root. */
async function seeded(rel: string, content: string): Promise<string> {
  root = await mkdtemp(join(tmpdir(), 'prefix-lint-'))
  const dir = join(root, 'packages/context/time-context', rel)
  await mkdir(dir, { recursive: true })
  const file = join(dir, 'section.ts')
  await writeFile(file, content, 'utf8')
  return root
}

describe('verify-prefix-stability', () => {
  it('fails a to-the-second ISO timestamp interpolated into prompt text', async () => {
    const tree = await seeded('src', [
      'export function section(): string {',
      '  const now = new Date().toISOString()',
      '  return `Current time: ${now}. Answer briefly.`',
      '}',
    ].join('\n'))
    // The lint scans the repo root; this corpus stands in for one.
    const failures = verifyPrefixStability(tree)
      .filter(failure => failure.includes('time-context'))
    expect(failures.length).toBeGreaterThan(0)
    expect(failures[0]).toContain('to-the-second ISO timestamp')
  })

  it('fails a random UUID interpolated into prompt-shaped text', async () => {
    const tree = await seeded('src', [
      'export function notice(): string {',
      '  const id = crypto.randomUUID()',
      "  return { text: `Run ${id} started.` , summary: 'x' }",
      '}',
    ].join('\n').replace('{ text:', 'text:'))
    const failures = verifyPrefixStability(tree).filter(failure => failure.includes('time-context'))
    expect(failures.length).toBeGreaterThan(0)
    expect(failures[0]).toContain('random UUID')
  })

  it('passes clean prompt text with no unstable interpolation', async () => {
    const tree = await seeded('src', [
      'export function section(): string {',
      '  return `Answer briefly. Cite sources.`',
      '}',
    ].join('\n'))
    expect(verifyPrefixStability(tree).filter(failure => failure.includes('time-context'))).toEqual([])
  })

  it('the justification marker opts the line out', async () => {
    const tree = await seeded('src', [
      'export function section(): string {',
      '  const now = new Date().toISOString()',
      '  return `Current time: ${now}.` // prefix-unstable: user asked for a clock',
      '}',
    ].join('\n'))
    expect(verifyPrefixStability(tree).filter(failure => failure.includes('time-context'))).toEqual([])
  })

  it('ignores non-prompt lines entirely', async () => {
    // A log id has no prompt-shaping intent (no system/text/summary seat and
    // no return-template body): the lint must not flag it even though the
    // line carries Date.now().
    const tree = await seeded('src', [
      'export function logId(): string {',
      '  const id = `req-${Date.now()}`',
      '  return id',
      '}',
    ].join('\n'))
    expect(verifyPrefixStability(tree).filter(failure => failure.includes('time-context'))).toEqual([])
  })
})
