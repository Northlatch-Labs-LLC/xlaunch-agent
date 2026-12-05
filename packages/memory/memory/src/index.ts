/**
 * Persistent workspace memory. One memory directory per workspace cwd —
 * `MEMORY.md` is the index, each entry is a markdown line carrying its
 * source-session id, and the whole store is byte-budgeted so memory can
 * never become its own token leak. The service owns storage and budgeting
 * only; the model-facing tool lives in `@xlaunch/tool-memory`.
 *
 * Layout (Devin Agent-Memory-Repo pattern, simplified to one directory):
 *
 *   <cwd>/.xlaunch/memory/MEMORY.md        — index: one line per entry
 *   <cwd>/.xlaunch/memory/entries/<id>.md  — full entry text
 *
 * @module @xlaunch/memory
 */

import { Context, Service } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

declare module '@xlaunch/cordis' {
  interface Context {
    memory: MemoryService
  }
}

/** Plugin config: the byte budget over the whole store. */
export interface MemoryConfig {
  /**
   * Maximum total bytes across index plus entries. Writing past it evicts
   * oldest-indexed entries until the write fits, so memory stays bounded by
   * construction — memory that grows unbounded is a token leak with extra steps.
   */
  readonly maxTotalBytes?: number
}

export const Config: z<MemoryConfig> = z.object({
  maxTotalBytes: z.number().min(512),
})

export const name = 'memory'

/** Default total budget: 64 KB — roughly 16K tokens when fully loaded. */
export const DEFAULT_MAX_TOTAL_BYTES = 64 * 1024

/** The index file name inside the memory directory. */
export const MEMORY_INDEX_NAME = 'MEMORY.md'

/** Directory holding full entry bodies. */
const ENTRIES_DIR = 'entries'

/** One memory entry as the index records it. */
export interface MemoryEntry {
  /** Stable entry id (the body filename stem). */
  readonly id: string
  /** One-line summary as the model wrote it. */
  readonly summary: string
  /** Session id that wrote the entry. */
  readonly sourceSession: string
  /** Epoch milliseconds the entry was written. */
  readonly writtenAt: number
}

/** One parsed index line. */
interface IndexLine extends MemoryEntry {
  /** Raw line in the index file. */
  readonly raw: string
}

/**
 * Parse the index into lines. The format is one entry per line:
 * `- [summary](entries/<id>.md) <iso-date> <session-id>`. Lines that fail to
 * parse are preserved verbatim on rewrite — foreign content in the index is
 * user data, never garbage to delete.
 * @param text - the index file content.
 * @returns parsed entry lines plus the header and foreign lines to render back verbatim on rewrite.
 */
function parseIndex(text: string): { header: string[]; lines: IndexLine[]; foreign: string[] } {
  const header: string[] = []
  const lines: IndexLine[] = []
  const foreign: string[] = []
  const pattern = /^- \[(.+?)\]\(entries\/([\w-]+)\.md\) (\d{4}-\d{2}-\d{2}T[^\s]+) (\S+)\s*$/u
  let pastHeader = false
  for (const line of text.split('\n')) {
    const match = pattern.exec(line)
    if (match !== null) {
      pastHeader = true
      lines.push({
        summary: match[1] ?? '',
        id: match[2] ?? '',
        writtenAt: Date.parse(match[3] ?? ''),
        sourceSession: match[4] ?? '',
        raw: line,
      })
      continue
    }
    if (!pastHeader && (line.startsWith('#') || line.trim().length === 0)) header.push(line)
    else if (line.trim().length > 0) foreign.push(line)
  }
  return { header, lines, foreign }
}

/** Render one index line. */
function renderIndexLine(entry: MemoryEntry): string {
  const iso = new Date(entry.writtenAt).toISOString()
  return `- [${entry.summary}](entries/${entry.id}.md) ${iso} ${entry.sourceSession}`
}

/**
 * The persistent workspace memory service. Registered as `ctx.memory`; all
 * operations are anchored to a workspace cwd and are safe to call
 * concurrently per entry (each write is one atomic file + one index rewrite).
 */
export class MemoryService extends Service {
  static Config = Config

  private readonly maxTotalBytes: number

  constructor(ctx: Context, config: MemoryConfig = {}) {
    super(ctx, 'memory')
    this.maxTotalBytes = config.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES
  }

  /** The memory directory for one workspace cwd. */
  private dirOf(cwd: string): string {
    return join(cwd, '.xlaunch', 'memory')
  }

  /**
   * List every entry, index order (oldest write first).
   * @param cwd - the workspace cwd memory is anchored to.
   * @returns the entries; empty when no memory exists yet.
   */
  async list(cwd: string): Promise<MemoryEntry[]> {
    let text: string
    try {
      text = await readFile(join(this.dirOf(cwd), MEMORY_INDEX_NAME), 'utf8')
    } catch {
      return []
    }
    return parseIndex(text).lines.map(({ id, summary, sourceSession, writtenAt }) => ({
      id,
      summary,
      sourceSession,
      writtenAt,
    }))
  }

  /**
   * Read one entry's full body.
   * @param cwd - the workspace cwd memory is anchored to.
   * @param id - the entry id from {@link list}.
   * @returns the entry text, or undefined when the id is unknown.
   */
  async read(cwd: string, id: string): Promise<string | undefined> {
    if (!/^[\w-]+$/u.test(id)) return undefined
    try {
      return await readFile(join(this.dirOf(cwd), ENTRIES_DIR, `${id}.md`), 'utf8')
    } catch {
      return undefined
    }
  }

  /**
   * Write one entry: body file, then index line. Enforces the total-byte
   * budget by evicting oldest-indexed entries (never the one just written).
   * The summary becomes the index line and should carry the information the
   * model needs to decide whether to read the full body.
   * @param cwd - the workspace cwd memory is anchored to.
   * @param input - the entry content and source facts.
   * @returns the written entry.
   */
  async write(cwd: string, input: { summary: string; content: string; sourceSession: string }): Promise<MemoryEntry> {
    const dir = this.dirOf(cwd)
    const entriesDir = join(dir, ENTRIES_DIR)
    await mkdir(entriesDir, { recursive: true })
    const id = randomUUID().slice(0, 8)
    const entry: MemoryEntry = {
      id,
      summary: input.summary.slice(0, 200),
      sourceSession: input.sourceSession,
      writtenAt: Date.now(),
    }
    await writeFile(join(entriesDir, `${id}.md`), input.content, 'utf8')

    const indexPath = join(dir, MEMORY_INDEX_NAME)
    // Read the index ONCE and keep every part of it: the entry lines drive
    // eviction, while the header and foreign lines are the operator's own
    // content and are rendered back verbatim (the contract in parseIndex's
    // JSDoc and the README). Rebuilding from a hardcoded header here is what
    // silently erased hand-written notes on every model write.
    let current = { header: [] as string[], lines: [] as MemoryEntry[], foreign: [] as string[] }
    try {
      current = parseIndex(await readFile(indexPath, 'utf8'))
    } catch {
      // no index yet — first write creates one
    }
    let lines = [...current.lines, entry]
    // Enforce the budget: index line bytes + entry body bytes, evicting
    // oldest first. The just-written entry is never evicted — if it alone
    // exceeds the budget, the write still lands and future evictions make
    // room; a store that cannot shrink below one oversized entry is a
    // configuration error the operator sees in the budget, not here.
    const sizeOf = async (line: MemoryEntry): Promise<number> =>
      renderIndexLine(line).length + 1
      + await readFile(join(entriesDir, `${line.id}.md`), 'utf8').then(t => t.length).catch(() => 0)
    let total = 0
    for (const line of lines) total += await sizeOf(line)
    while (total > this.maxTotalBytes && lines.length > 1) {
      const evicted = lines.shift()
      if (evicted === undefined) break
      total -= await sizeOf(evicted)
      await rm(join(entriesDir, `${evicted.id}.md`), { force: true })
    }
    lines = lines.filter(line => line.id !== entry.id || line.writtenAt === entry.writtenAt)
    const header = current.header.length > 0 ? current.header : ['# Workspace memory', '']
    await writeFile(
      indexPath,
      [...header, ...lines.map(renderIndexLine), ...current.foreign, ''].join('\n'),
      'utf8',
    )
    return entry
  }

  /**
   * Delete one entry: its body file and its index line. Hand-written header and
   * foreign lines are kept, exactly as on write. Deleting an unknown id is a
   * no-op so a stale id from an old session cannot fail a later one.
   * @param cwd - the workspace cwd memory is anchored to.
   * @param id - the entry id from {@link list}.
   * @returns true when an entry was removed.
   */
  async delete(cwd: string, id: string): Promise<boolean> {
    if (!/^[\w-]+$/u.test(id)) return false
    const dir = this.dirOf(cwd)
    const indexPath = join(dir, MEMORY_INDEX_NAME)
    let current: ReturnType<typeof parseIndex>
    try {
      current = parseIndex(await readFile(indexPath, 'utf8'))
    } catch {
      return false
    }
    if (!current.lines.some(line => line.id === id)) return false
    await rm(join(dir, ENTRIES_DIR, `${id}.md`), { force: true })
    const header = current.header.length > 0 ? current.header : ['# Workspace memory', '']
    await writeFile(
      indexPath,
      [...header, ...current.lines.filter(line => line.id !== id).map(renderIndexLine), ...current.foreign, ''].join('\n'),
      'utf8',
    )
    return true
  }
}

export default MemoryService
