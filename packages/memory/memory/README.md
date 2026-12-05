---
description: "Persistent workspace memory service: a byte-budgeted markdown memory directory anchored to the workspace cwd, with a MEMORY.md index whose hand-written lines survive every model write, and entries that list, read, write and delete by id."
kind: "package-reference"
---

# @xlaunch/memory

## Summary

`xlaunch-memory` is persistent workspace memory: a byte-budgeted markdown memory directory anchored to the session's workspace cwd, exposed as `ctx.memory`. `MEMORY.md` is the human- and model-readable index — one line per entry with its summary, write date, and source session — and each entry's full text lives beside it under `entries/`. The service owns storage, index parsing, and the byte budget; the model-facing `memory` tool and its durable catalog live in `@xlaunch/tool-memory`.

## Table of Contents

- [Layout](#layout)
- [Budget](#budget)
- [Setup](#setup)
- [Dev Note](#dev-note)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

## Layout

```
<workspace>/.xlaunch/memory/MEMORY.md        # index: - [summary](entries/<id>.md) <iso-date> <session-id>
<workspace>/.xlaunch/memory/entries/<id>.md  # full entry text
```

Memory follows the project, not the user: the same workspace recalled from any session — or any harness — sees the same memory. The index is plain markdown a person can read and edit; unparseable lines are preserved verbatim on rewrite, never deleted.

## Budget

`maxTotalBytes` (default 64 KB ≈ 16K tokens fully loaded) caps index plus entries combined. A write that crosses the budget evicts oldest-indexed entries until it fits; the just-written entry is never evicted. Memory that grows unbounded is a token leak with extra steps, so the ceiling is part of the store, not an operator aspiration.

## Setup

```yaml
- id: memory
  name: '@xlaunch/memory'
```

Mount alongside `@xlaunch/tool-memory` when agents should remember across sessions. Configuration: `maxTotalBytes` (minimum 512). The service API is `list`, `read`, `write`, `delete`; `write` and `delete` both preserve hand-written header and foreign lines in `MEMORY.md` verbatim (`tests/index-preservation.spec.ts` pins this).

## Dev Note

The index is parsed, never trusted: `parseIndex` separates entry lines from the operator's header and foreign lines, and every rewrite (write, delete, eviction) renders both back verbatim — `tests/index-preservation.spec.ts` is the contract. Entry ids are the first 8 chars of a UUID; the index regex in `parseIndex` is the single source of the line format. Memory is per-workspace by design; there is deliberately no process-global registry to invalidate.

## Model Experience

### Workspace memory entries

#### What the model sees

Nothing from this package directly; `@xlaunch/tool-memory` is the model-facing surface. Indirectly, every entry this service stores becomes model-visible text when the tool lists or reads it — the summary line is what the model reads to decide whether to open an entry, and the body is what it reads when it does.

##### Shown to the model as

```markdown
- <8-char id> [<yyyy-mm-dd> by <session8>]: <summary, at most 200 chars>
```

#### Token effect

Only on demand: a `list` costs one line per entry (bounded by the byte budget, 64 KB by default, so the whole index is at most about 16K tokens even fully loaded); a `read` costs the one entry's body. Nothing rides in the system prompt.

#### KV Cache effect

None. Memory content is never part of the cached prefix; it arrives as tool-result content inside a turn, so reading memory neither builds nor invalidates the prompt cache.

## Known Limitations and Deferred Work

- One memory directory per workspace; there is no cross-project memory and no user-global memory.
- `delete` removes an entry (body and index line) but the model cannot edit one in place: a correction is a new entry that supersedes the old, then a `delete` of the old. Editing an entry's text is a person-with-an-editor operation (the files are plain markdown on purpose).
- Eviction is oldest-indexed-first, not relevance-ranked; the index ordering is the eviction priority.
