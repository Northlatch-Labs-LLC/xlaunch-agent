/**
 * Prefix-stability lint: the Manus anti-patterns, codified as a gate. A
 * to-the-second timestamp or per-request random id that reaches the durable
 * request prefix invalidates the provider cache from that token onward —
 * the single most expensive bug class a harness can ship (hits cost ~5% of
 * input price; a broken prefix pays full price every request).
 *
 * What the lint checks, over the harness's own prompt-shaping sources:
 * 1. No `new Date().toISOString()` / `Date.now()`-derived ISO-timestamp text
 *    is interpolated into a `system:` prompt section or a durable notice.
 *    Time belongs in `time-context`, which projects into the *tail*, not
 *    the prefix.
 * 2. No `Math.random()`/`crypto.randomUUID()` interpolated into the same.
 * 3. `request/header`-logged envelopes are compared for consecutive-turn
 *    prefix stability in the unit specs (dynamic; not statically lintable).
 *
 * The check is deliberately lexical and narrow — it flags the two patterns
 * that have actually shipped — and runs over the packages that shape model
 * prompts. A hit is a hard error; an intentional timestamp carries a
 * `prefix-unstable:` justification comment on the same line.
 *
 * @module scripts/verify-prefix-stability
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Directory roots scanned for prompt-shaping sources. */
const SCAN_ROOTS = [
  'packages/context',
  'packages/core/system-prompt',
  'packages/core/agent-loop',
  'packages/guard',
  'packages/client/web',
] as const

/**
 * Unstable *assignment expressions*: the right-hand side of a variable
 * initialization. Interpolation patterns live separately because the
 * unstable value travels through a variable into the template.
 */
const UNSTABLE_ASSIGNMENTS: ReadonlyArray<{ pattern: RegExp; why: string }> = [
  { pattern: /toISOString\(\)/u, why: 'to-the-second ISO timestamp' },
  { pattern: /Date\.now\(\)/u, why: 'wall-clock millis' },
  { pattern: /Math\.random\(\)/u, why: 'per-call random value' },
  { pattern: /crypto\.randomUUID\(\)/u, why: 'per-call random UUID' },
]

/** The patterns that break a cacheable prefix when interpolated as text. */
const UNSTABLE_PATTERNS: ReadonlyArray<{ pattern: RegExp; why: string }> = [
  {
    // to-the-second ISO text, the Manus-named killer
    pattern: /`[^`]*\$\{[^}]*toISOString\(\)[^}]*\}[^`]*`/u,
    why: 'to-the-second ISO timestamp interpolated into template text',
  },
  {
    pattern: /`[^`]*\$\{[^}]*Date\.now\(\)[^}]*\}[^`]*`/u,
    why: 'wall-clock millis interpolated into template text',
  },
  {
    pattern: /`[^`]*\$\{[^}]*Math\.random\(\)[^}]*\}[^`]*`/u,
    why: 'per-call random value interpolated into template text',
  },
  {
    pattern: /`[^`]*\$\{[^}]*crypto\.randomUUID\(\)[^}]*\}[^`]*`/u,
    why: 'per-call random UUID interpolated into template text',
  },
]

/** Justification marker that opts one line out; the why must follow it. */
const JUSTIFICATION = 'prefix-unstable:'

/**
 * Collect TypeScript source files under one root, skipping tests, libs, and
 * node_modules.
 * @param root - absolute directory to walk.
 * @returns absolute source file paths.
 */
function sourcesUnder(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) {
        if (entry === 'node_modules' || entry === 'lib' || entry === 'tests') continue
        walk(full)
        continue
      }
      if (entry.endsWith('.ts') && !entry.endsWith('.spec.ts') && !entry.endsWith('.d.ts')) out.push(full)
    }
  }
  walk(root)
  return out
}

/**
 * Run the lint. Two-pass: first collect the file's unstable *assignments*
 * (`const x = new Date().toISOString()` and friends), then flag
 * prompt-shaped lines that interpolate those variables — the common shape
 * puts the clock on its own line and the prompt on the next.
 * @param repoRoot - repository root.
 * @returns the human-readable failure list; empty when clean.
 */
export function verifyPrefixStability(repoRoot: string): string[] {
  const failures: string[] = []
  for (const scanRoot of SCAN_ROOTS) {
    const absolute = join(repoRoot, scanRoot)
    let files: string[] = []
    try {
      files = sourcesUnder(absolute)
    } catch {
      continue // a root that does not exist in this checkout is not a failure
    }
    for (const file of files) {
      const lines = readFileSync(file, 'utf8').split('\n')
      // Pass 1: variables assigned from unstable expressions.
      const unstableVars = new Map<string, string>()
      for (const line of lines) {
        for (const { pattern, why } of UNSTABLE_ASSIGNMENTS) {
          const match = /(?:const|let)\s+(\w+)\s*=\s*(.+);?/u.exec(line)
          if (match !== null && pattern.test(match[2] ?? '')) {
            unstableVars.set(match[1] ?? '', why)
          }
        }
      }
      // Pass 2: prompt-shaped lines interpolating those variables, or
      // carrying an unstable expression inline.
      for (const [index, line] of lines.entries()) {
        if (line.includes(JUSTIFICATION)) continue
        const promptShaped = /system|text:|summary:|section\(|return\s+`/u.test(line)
        if (!promptShaped) continue
        for (const { pattern, why } of UNSTABLE_PATTERNS) {
          if (pattern.test(line)) {
            failures.push(
              `${scanRoot}${file.slice(repoRoot.length + scanRoot.length)}:${String(index + 1)}: ${why}`
              + ` reaches prompt-shaped text; move it to the context tail or justify with "${JUSTIFICATION}"`,
            )
          }
        }
        for (const [name, why] of unstableVars) {
          if (new RegExp(`\\$\\{[^}]*\\b${name}\\b[^}]*\\}`).test(line)) {
            failures.push(
              `${scanRoot}${file.slice(repoRoot.length + scanRoot.length)}:${String(index + 1)}: ${why}`
              + ` (from "${name}") reaches prompt-shaped text; move it to the context tail or justify with "${JUSTIFICATION}"`,
            )
          }
        }
      }
    }
  }
  return failures
}

const isDirectRun = process.argv[1] !== undefined && import.meta.url === `file://${process.argv[1]}`
if (isDirectRun) {
  const failures = verifyPrefixStability(process.cwd())
  if (failures.length > 0) {
    for (const failure of failures) console.error(`prefix-stability: ${failure}`)
    console.error(`verify-prefix-stability: ${String(failures.length)} unstable prefix source(s)`)
    process.exit(1)
  }
  console.log('verify-prefix-stability: prompt-shaping sources are prefix-stable.')
}
