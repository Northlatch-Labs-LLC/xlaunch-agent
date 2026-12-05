# @xlaunch/memory

## Summary

`xlaunch-memory` is persistent workspace memory: a byte-budgeted markdown memory directory anchored to the session's workspace cwd, exposed as `ctx.memory`. `MEMORY.md` is the human- and model-readable index — one line per entry with its summary, write date, and source session — and each entry's full text lives beside it under `entries/`. The service owns storage, index parsing, and the byte budget; the model-facing `memory` tool and its durable catalog live in `@xlaunch/tool-memory`.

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

## Known Limitations and Deferred Work

- One memory directory per workspace; there is no cross-project memory and no user-global memory.
- `delete` removes an entry (body and index line) but the model cannot edit one in place: a correction is a new entry that supersedes the old, then a `delete` of the old. Editing an entry's text is a person-with-an-editor operation (the files are plain markdown on purpose).
- Eviction is oldest-indexed-first, not relevance-ranked; the index ordering is the eviction priority.
