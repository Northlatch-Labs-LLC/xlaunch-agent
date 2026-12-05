---
description: "Model-facing persistent memory: a `memory` tool with list, read, write (evidence required) and delete actions over the workspace memory directory, plus a durable once-per-agent catalog naming where memory lives and what belongs in it."
kind: "package-reference"
---

# @xlaunch/tool-memory

## Summary

`xlaunch-tool-memory` is the model-facing persistent memory surface: a `memory` tool with four actions — `list` (index summaries), `read` (one entry's full text), `write` (save a durable fact; `evidence` is required and the write is refused without it), `delete` (remove a wrong or stale entry) — over the workspace memory directory from `@xlaunch/memory`, plus a durable one-time catalog notice telling the model where memory lives and what belongs in it. Mount it so agents stop re-deriving the same project facts every session.

## Table of Contents

- [The tool](#the-tool)
- [Catalog injection](#catalog-injection)
- [Setup](#setup)
- [Dev Note](#dev-note)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

## The tool

| Action | Arguments | Effect |
| --- | --- | --- |
| `list` | — | Index summaries with entry ids, dates, source sessions |
| `read` | `id` | Full text of one entry |
| `write` | `summary`, `content` | Save an entry; the summary becomes its index line |

Writes are anchored to the calling session's workspace cwd and stamped with the session id, so every entry carries its own provenance. The tool refuses sessions without a workspace — memory follows projects, not users.

## Catalog injection

The first step boundary of each agent that sees the tool receives one durable `<system-reminder>` catalog: the memory path, the four actions, and the remember/no-remember guidance (remember decisions, non-obvious constraints, verified facts; never transient state or secrets). The notice is once per agent across the whole session including resumes — never re-injected — and disappears when the tool does. A session without a workspace gets neither the tool's catalog nor the notice.

## Setup

```yaml
- id: memory
  name: '@xlaunch/memory'

- id: tool-memory
  name: '@xlaunch/tool-memory'
```

Requires `@xlaunch/memory` (the service). Configuration is none by design: budget lives on the service, guidance is pinned model-visible text covered by spec.

## Dev Note

The catalog is deduplicated against both the session log and the incoming messages, so a resumed session never re-injects it; it dies with the tool's fiber. `evidence` is enforced in `execute`, not in the schema description — a direct caller bypassing the tool still meets the refusal. The write card renders as `edit` because `ToolCallKind` has no `write` member; `edit` is the mutating kind. Specs in `tests/memory.spec.ts` run the real agent loop through the real executor.

## Model Experience

### The `memory` tool and its catalog

#### What the model sees

One tool schema (`memory`: `action` list/read/write/delete, `id`, `summary`, `content`, `evidence`) in every request the tool is mounted for, plus one durable `<system-reminder>` catalog at the first step boundary of each agent — never re-injected on resume, and absent when the tool is or the session has no workspace.

##### Catalog as the model reads it

```markdown
<system-reminder>
Persistent workspace memory is available at <cwd>/.xlaunch/memory (MEMORY.md is the index).
Use the `memory` tool: `list` to see what this workspace already knows, `read` for a full entry, `write` to save a durable fact for future sessions (it must name its evidence), `delete` to remove one that proved wrong or stale.
Remember: project decisions, non-obvious constraints, and verified facts that would otherwise be re-derived. Do not remember transient state, secrets, or anything the user asked you not to persist. A memory entry should be readable standalone and name its evidence.
</system-reminder>
```

#### Token effect

The tool schema rides every request (see the tool catalog for its byte size); the catalog is a one-time message per agent. A `list` costs one line per entry, a `read` one body, both bounded by the service's byte budget.

#### KV Cache effect

The catalog is injected once as a durable user-role message, so it lands inside the cached prefix for the rest of the session rather than churning it; a resumed session does not re-inject, so the prefix is stable across resume.

## Known Limitations and Deferred Work

- `delete` exists; in-place edit does not. A correction is a new entry (with its own `evidence`) plus a `delete` of the superseded one; editing an entry's text is a person-with-an-editor operation.
- `write` refuses an entry with no `evidence` (enforced in the executor). This blocks the unevidenced "verified fact" but cannot judge whether the evidence cited is real — an operator review surface for agent-written entries is still deferred (no UI reads `.xlaunch/memory` yet).
- The catalog tells the model what memory is for but cannot force good summaries; the summary is the index line, so a bad summary buries the entry.
