/**
 * Model-facing persistent memory: a `memory` tool (list/read/write) over the
 * workspace memory directory, plus a one-time durable catalog notice naming
 * the memory location and the remember-before-trust guidance. The catalog
 * mirrors the skill-catalog pattern: plugin-source, digest-deduplicated, and
 * removed when the tool is absent.
 * @module @xlaunch/tool-memory
 */

import type { Agent, PreStepDecision } from '@xlaunch/agent'
import type { Context } from '@xlaunch/cordis'
import { createUserMessage } from '@xlaunch/llm'
import type { UserMessage } from '@xlaunch/llm'
import { defineTool } from '@xlaunch/tools'
import type { MemoryEntry } from '@xlaunch/memory'

declare module '@xlaunch/cordis' {
  interface Context {
    memory: import('@xlaunch/memory').MemoryService
  }
}

export const name = 'tool-memory'
export const inject = ['tools', 'memory'] as const

/** The message source kind for the memory catalog injection. */
export interface MemoryCatalogSource {
  readonly kind: 'memory-catalog'
  readonly form: 'notice'
}

declare module '@xlaunch/llm' {
  interface MessageSourceMap {
    'memory-catalog': MemoryCatalogSource
  }
}

/** Render the durable one-time catalog notice. */
function renderCatalog(cwd: string): UserMessage {
  return createUserMessage({
    content: [{
      type: 'text',
      text: [
        '<system-reminder>',
        `Persistent workspace memory is available at ${cwd}/.xlaunch/memory (MEMORY.md is the index).`,
        'Use the `memory` tool: `list` to see what this workspace already knows, `read` for a full entry, `write` to save a durable fact for future sessions (it must name its evidence), `delete` to remove one that proved wrong or stale.',
        'Remember: project decisions, non-obvious constraints, and verified facts that would otherwise be re-derived. Do not remember transient state, secrets, or anything the user asked you not to persist. A memory entry should be readable standalone and name its evidence.',
        '</system-reminder>',
      ].join('\n'),
    }],
    source: { kind: 'memory-catalog', form: 'notice' },
  })
}

/**
 * Mount the memory tool and its catalog. The catalog is injected once per
 * agent at the first step boundary and only while the tool is visible to
 * that agent's composition.
 * @param ctx - the composition context carrying `tools` and `memory`.
 */
export function apply(ctx: Context): void {
  const memoryTool = defineTool({
    name: 'memory',
    description: 'Persistent workspace memory across sessions. list: see remembered entries. read: full text of one entry. write: save a durable fact (decision, constraint, verified fact) for future sessions — must name its evidence. delete: remove an entry that proved wrong or stale.',
    parameters: {
      action: { type: 'string', required: true, description: "One of 'list', 'read', 'write', 'delete'." },
      id: { type: 'string', description: "Entry id — required for 'read' and 'delete'." },
      summary: { type: 'string', description: "One-line summary for the index — required for 'write'." },
      content: { type: 'string', description: "Full entry text — required for 'write'." },
      evidence: { type: 'string', description: "What verifies this fact (a command output, file:line, or the user's explicit statement) — required for 'write'; the write is refused without it." },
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
      if (cwd === undefined) throw new Error('memory requires a session with a workspace cwd')
      if (args.action === 'list') {
        const entries: MemoryEntry[] = await ctx.memory.list(cwd)
        if (entries.length === 0) return { text: 'No memory entries yet for this workspace. Use write to save a durable fact.' }
        const lines = entries.map(entry =>
          `- ${entry.id} [${new Date(entry.writtenAt).toISOString().slice(0, 10)} by ${entry.sourceSession.slice(0, 8)}]: ${entry.summary}`,
        )
        return { text: `${String(entries.length)} memory entr${entries.length === 1 ? 'y' : 'ies'}:\n${lines.join('\n')}` }
      }
      if (args.action === 'read') {
        if (typeof args.id !== 'string' || args.id.length === 0) throw new Error("read requires the entry 'id'")
        const body = await ctx.memory.read(cwd, args.id)
        if (body === undefined) throw new Error(`memory entry "${args.id}" is unknown`)
        return { text: body }
      }
      if (args.action === 'write') {
        if (typeof args.summary !== 'string' || args.summary.trim().length === 0) throw new Error("write requires a one-line 'summary'")
        if (typeof args.content !== 'string' || args.content.trim().length === 0) throw new Error("write requires the full 'content'")
        // Enforcement, not advice: an entry with no evidence is exactly the
        // hallucinated-"verified fact" shape that made the operator delete a
        // prior memory system. The executor refuses it here.
        if (typeof args.evidence !== 'string' || args.evidence.trim().length === 0) throw new Error("write requires 'evidence': what verifies this fact (command output, file:line, or the user's explicit statement)")
        const entry = await ctx.memory.write(cwd, {
          summary: args.summary,
          content: `Evidence: ${args.evidence.trim()}\n\n${args.content}`,
          sourceSession: exec.agent === undefined ? 'unknown' : exec.agent.session.id,
        })
        return { text: `Remembered as ${entry.id}: ${entry.summary}` }
      }
      if (args.action === 'delete') {
        if (typeof args.id !== 'string' || args.id.length === 0) throw new Error("delete requires the entry 'id'")
        const removed = await ctx.memory.delete(cwd, args.id)
        return { text: removed ? `Deleted memory entry ${args.id}` : `No memory entry "${args.id}" to delete` }
      }
      throw new Error(`unknown memory action ${JSON.stringify(args.action)}; expected list, read, write, or delete`)
    },
    presentCall(args) {
      const mutating = args.action === 'write' || args.action === 'delete'
      const kind = args.action === 'delete' ? 'delete' : mutating ? 'edit' : 'read'
      return { card: 'generic', title: `Memory ${args.action}`.trim(), kind, rawInput: args.action }
    },
  })
  ctx.tools.register(memoryTool)

  ctx.on('agent/pre-step', async ({ agent }: { agent: Agent }, next): Promise<PreStepDecision> => {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    if (ctx.tools.get(memoryTool.name, agent) !== memoryTool) return decision
    const cwd = agent.session.header.cwd
    // A session without a workspace has nothing to anchor memory to; the
    // tool itself refuses per call, so the catalog stays honest by staying
    // absent here too.
    if (cwd === undefined) return decision
    // Once per agent across the whole session: the durable log and the
    // incoming messages both count — a resumed session must not re-catalog.
    const catalogSeen = agent.session.snapshotEvents()
      .some(event => event.type === 'user/message' && (event.data as { source?: { kind?: unknown } } | undefined)?.source?.kind === 'memory-catalog')
      || decision.messages.some(message =>
        (message.source as { kind?: unknown } | undefined)?.kind === 'memory-catalog')
    if (catalogSeen) return decision
    return { ...decision, messages: [...decision.messages, renderCatalog(cwd)] }
  })
}
