/** Shared repository file discovery and line-oriented reference scanning. */

import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

/**
 * Expand a repository-relative glob without fs.globSync. Node's fs.globSync
 * follows a symlink that points at a FILE and descends into it as a directory
 * under `**` on Node 22.19.0 (the engines floor this repo supports), throwing
 * ENOTDIR before any caller can filter — a CI-only failure for a macOS-clean
 * tree. This walk stats each entry and only recurses into real directories,
 * so a file symlink is yielded as a file and never entered. Only the forms the
 * gates use are supported: `*`, `**`, and literal segments.
 * @param pattern - repository-relative glob.
 * @returns repository-relative, `/`-separated matches, sorted.
 */
function expand(root: string, pattern: string): string[] {
  const segs = pattern.split('/')
  const out: string[] = []
  const visited = new Set<string>([realpathSync(root)])
  const walk = (dir: string, i: number): void => {
    const seg = segs[i]
    if (seg === undefined) { out.push(dir); return }
    if (seg === '**') {
      walk(dir, i + 1)
      for (const name of readdirSync(dir)) {
        // fs.globSync's `**` never enters node_modules; neither does this walk.
        // It also must not follow a symlinked directory it has already entered
        // (pnpm links packages into cycles), so recursion keys on realpath.
        if (name === 'node_modules' || name.startsWith('.')) continue
        const next = join(dir, name)
        if (!statSync(next, { throwIfNoEntry: false })?.isDirectory()) continue
        const real = realpathSync(next)
        if (visited.has(real)) continue
        visited.add(real)
        walk(next, i)
      }
      return
    }
    if (seg.includes('*')) {
      const re = new RegExp(`^${seg.split('*').map(escapeRe).join('.*')}$`)
      const last = i + 1 === segs.length
      for (const name of readdirSync(dir)) {
        if (!re.test(name)) continue
        const next = join(dir, name)
        // A `*` may match a file (e.g. .DS_Store, a README) while more segments
        // remain; only a real directory can carry the walk onward. A trailing
        // `*` keeps whatever it matched — the caller stats and filters it.
        if (!last && !statSync(next, { throwIfNoEntry: false })?.isDirectory()) continue
        walk(next, i + 1)
      }
      return
    }
    const next = join(dir, seg)
    if (statSync(next, { throwIfNoEntry: false }) !== undefined) walk(next, i + 1)
  }
  // Only a LITERAL first segment can be pre-checked for existence; `**` and `*`
  // are resolved by the walk itself.
  const first = segs[0] ?? ''
  if (first === '' ) return []
  if (!first.includes('*') && statSync(resolve(root, first), { throwIfNoEntry: false }) === undefined) return []
  walk(root, 0)
  return [...new Set(out.map(p => relative(root, p).split(sep).join('/')))].sort()
}

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** One authored path plus its canonical target for symlink deduplication. */
export interface RepoFile {
  /** Absolute path matched by the caller's glob. */
  abs: string
  /** Absolute canonical path used only for deduplication. */
  real: string
}

/** A rejected line-oriented repository reference. */
export interface ReferenceViolation {
  /** Repo-relative file containing the reference. */
  file: string
  /** 1-based line containing the reference. */
  line: number
  /** Normalized reference text. */
  ref: string
}

/** Whether a repository path is frozen Agent Note history, not evolving source prose. */
export function isArchivedAgentNotePath(path: string): boolean {
  return path.replaceAll('\\', '/').startsWith('.agents/notes/archived/')
}

/**
 * Expand repository-relative globs and deduplicate symlinked files.
 * @param root - absolute repository root.
 * @param patterns - repository-relative glob patterns, processed in order.
 * @param isExcluded - optional predicate over each matched relative path.
 * @returns matched files in stable first-seen order.
 */
export function uniqueRepoFiles(
  root: string,
  patterns: readonly string[],
  isExcluded: (relativePath: string) => boolean = () => false,
): RepoFile[] {
  const seen = new Set<string>()
  const files: RepoFile[] = []
  for (const pattern of patterns) {
    for (const repoPath of expand(root, pattern)) {
      if (isExcluded(repoPath)) continue
      const abs = resolve(root, repoPath)
      // fs.globSync's `**` follows a symlink that points at a FILE and descends
      // into it as if it were a directory on some platforms (Linux, Node
      // 22.19: a match of `snapshots/**/x.md` against a symlinked x.md also
      // yields `x.md/x.md`). realpathSync then lstat's through a file and
      // throws ENOTDIR. A glob match is only a real input if it is a regular
      // file; anything else is the glob overshooting a symlink.
      if (!statSync(abs, { throwIfNoEntry: false })?.isFile()) continue
      const real = realpathSync(abs)
      if (seen.has(real)) continue
      seen.add(real)
      files.push({ abs, real })
    }
  }
  return files
}

/**
 * Scan regex matches line by line and return the normalized matches rejected by
 * a caller predicate.
 * @param root - absolute repository root used for violation paths.
 * @param absPath - absolute text-file path to scan.
 * @param pattern - global regex matched independently against each line.
 * @param normalize - maps raw regex text to the reference the gate evaluates.
 * @param isViolation - returns true when the normalized reference is invalid.
 * @returns every rejected reference in source order.
 */
export function findReferenceViolations(
  root: string,
  absPath: string,
  pattern: RegExp,
  normalize: (raw: string) => string,
  isViolation: (ref: string) => boolean,
): ReferenceViolation[] {
  const file = relative(root, absPath).split(sep).join('/')
  const out: ReferenceViolation[] = []
  const lines = readFileSync(absPath, 'utf8').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line === undefined) continue
    for (const match of line.matchAll(pattern)) {
      const ref = normalize(match[0])
      if (isViolation(ref)) out.push({ file, line: i + 1, ref })
    }
  }
  return out
}
