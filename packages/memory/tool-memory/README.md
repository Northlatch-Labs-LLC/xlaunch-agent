# @xlaunch/tool-memory

## Summary

`xlaunch-tool-memory` is the model-facing persistent memory surface: a `memory` tool with four actions — `list` (index summaries), `read` (one entry's full text), `write` (save a durable fact; `evidence` is required and the write is refused without it), `delete` (remove a wrong or stale entry) — over the workspace memory directory from `@xlaunch/memory`, plus a durable one-time catalog notice telling the model where memory lives and what belongs in it. Mount it so agents stop re-deriving the same project facts every session.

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

## Known Limitations and Deferred Work

- `delete` exists; in-place edit does not. A correction is a new entry (with its own `evidence`) plus a `delete` of the superseded one; editing an entry's text is a person-with-an-editor operation.
- `write` refuses an entry with no `evidence` (enforced in the executor). This blocks the unevidenced "verified fact" but cannot judge whether the evidence cited is real — an operator review surface for agent-written entries is still deferred (no UI reads `.xlaunch/memory` yet).
- The catalog tells the model what memory is for but cannot force good summaries; the summary is the index line, so a bad summary buries the entry.
