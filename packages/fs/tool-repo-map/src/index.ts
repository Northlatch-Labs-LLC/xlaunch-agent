/**
 * Model-facing workspace map: one deterministic, budgeted orientation tree
 * per call — the Aider repo-map middle path. Deep search wins long-horizon
 * work but costs turns on first contact; the map answers "what is this
 * workspace and where do I look" in one call.
 *
 * Determinism is doctrine: the walk is breadth-first with sorted entries and
 * a byte budget, so the same tree state renders the same bytes — the output
 * is prefix-stable and safe to sit early in a conversation. It projects no
 * durable prompt content and injects nothing; the model calls it.
 *
 * @module @xlaunch/tool-repo-map
 */

import type { Context } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
import type { FileSystem, FsDirEntry } from '@xlaunch/fs'
import { defineTool } from '@xlaunch/tools'

declare module '@xlaunch/cordis' {
  interface Context {
    fs: FileSystem
  }
}

export const name = 'tool-repo-map'
export const inject = ['tools', 'fs'] as const

/** Tool config: byte budget over the rendered map. */
export interface Config {
  /** Maximum rendered bytes; the walk stops expanding at the cap. Default 8 KB. */
  readonly maxBytes?: number
  /** Maximum directory depth. Default 6. */
  readonly maxDepth?: number
}

export const Config: z<Config> = z.object({
  maxBytes: z.number().min(128),
  maxDepth: z.number().min(1).max(24),
})

/** Directories that are noise for orientation, by basename. */
const IGNORED_BASENAMES: ReadonlySet<string> = new Set([
  'node_modules', '.git', 'dist', 'lib', 'build', 'out', '.xlaunch',
  '.cache', 'coverage', '.next', '.turbo', 'vendor', '__pycache__', '.venv',
])

/** A file worth naming in an orientation map, by extension. */
const INTERESTING_EXTENSIONS: ReadonlySet<string> = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.rb',
  '.java', '.kt', '.swift', '.c', '.h', '.cpp', '.hpp', '.cs', '.php',
  '.md', '.json', '.yaml', '.yml', '.toml', '.sql', '.sh', '.html', '.css',
])

const DEFAULT_MAX_BYTES = 8 * 1024
const DEFAULT_MAX_DEPTH = 6
const PER_ENTRY_RESERVE = 2 // suffix bytes: '\n' plus possible truncation marker

/**
 * Render one node line: directories with a trailing slash, files plain.
 * @param name - the basename.
 * @param type - the entry type.
 * @param depth - the zero-based depth (indent is two spaces per level).
 * @returns the rendered line without newline.
 */
function renderLine(name: string, type: string, depth: number): string {
  const indent = '  '.repeat(depth)
  return `${indent}${name}${type === 'directory' ? '/' : ''}`
}

/**
 * The workspace map tool. One call renders a breadth-first, budget-capped
 * tree of the workspace: directories first (sorted), then interesting files
 * (sorted), depth- and byte-limited. The walk tracks spent bytes as it
 * renders so the completed value — the only thing the model sees — always
 * respects the cap.
 * @param ctx - composition context carrying `tools` and `fs`.
 */
export function apply(ctx: Context, config: Config = {}): void {
  const maxBytes = config.maxBytes ?? DEFAULT_MAX_BYTES
  const maxDepth = config.maxDepth ?? DEFAULT_MAX_DEPTH

  const mapTool = defineTool({
    name: 'repo_map',
    description: 'One-call orientation map of this workspace: directories and notable files as a budgeted tree, breadth-first, most relevant structure first. Call this before searching when you first touch an unfamiliar workspace; follow with glob/grep for anything specific.',
    parameters: {
      subdirectory: { type: 'string', description: 'Optional subdirectory to map instead of the workspace root.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { text: { type: 'string', required: true } },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    async execute(args, exec) {
      const cwd = exec.agent?.session.header.cwd
      if (cwd === undefined) throw new Error('repo_map requires a session with a workspace cwd')
      const fs = ctx.fs
      const base = typeof args.subdirectory === 'string' && args.subdirectory.length > 0
        ? args.subdirectory
        : '.'
      const lines: string[] = []
      let spent = 0

      /**
       * Append one line against the budget.
       * @param line - the rendered line.
       * @returns false when the budget is exhausted and the line was dropped.
       */
      const emit = (line: string): boolean => {
        const cost = line.length + 1
        if (spent + cost > maxBytes - PER_ENTRY_RESERVE) return false
        spent += cost
        lines.push(line)
        return true
      }

      /**
       * Breadth-first presentation, depth-first traversal order for the
       * budget: shallow content wins.
       * @param relativeDir - workspace-relative directory path.
       * @param depth - zero-based depth of the children.
       * @returns false when the budget stopped the walk.
       */
      const walk = async (relativeDir: string, depth: number): Promise<boolean> => {
        if (depth > maxDepth) return true
        let target
        try {
          target = await fs.resolve(relativeDir, { cwd })
        } catch {
          return true
        }
        const entries: FsDirEntry[] = await fs.listDir(target).catch((): FsDirEntry[] => [])
        const dirs = entries
          .filter(entry => entry.type === 'directory' && !IGNORED_BASENAMES.has(entry.name))
          .map(entry => entry.name)
          .sort()
        const files = entries
          .filter(entry => entry.type === 'file' && INTERESTING_EXTENSIONS.has(entry.name.slice(entry.name.lastIndexOf('.'))))
          .map(entry => entry.name)
          .sort()
        for (const dir of dirs) {
          if (!emit(renderLine(dir, 'directory', depth))) return false
        }
        for (const file of files) {
          if (!emit(renderLine(file, 'file', depth))) return false
        }
        for (const dir of dirs) {
          if (!(await walk(relativeDir === '.' ? dir : `${relativeDir}/${dir}`, depth + 1))) return false
        }
        return true
      }

      emit(renderLine(base === '.' ? '.' : base, 'directory', 0))
      const complete = await walk(base, 1)
      const suffix = complete ? '' : `\n… truncated at ${String(maxBytes)} bytes — narrow with subdirectory or read glob results instead`
      return { text: lines.join('\n') + suffix }
    },
    presentCall(args) {
      const target = typeof args.subdirectory === 'string' && args.subdirectory.length > 0 ? args.subdirectory : '.'
      return { card: 'generic', title: `Map ${target}`, kind: 'read', rawInput: target }
    },
  })
  ctx.tools.register(mapTool)
}
