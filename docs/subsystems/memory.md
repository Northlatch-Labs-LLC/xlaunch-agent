# Memory

The Memory subsystem is the instruction files the agent loads at the start of a session — `AGENTS.md`, `CLAUDE.md`, and their local overlays — listed, read and written from Settings. `ctx.memoryController` is the host owner of the `memory` Remote.

This is not a general file API. The only paths it touches are the ones the instruction loader itself would load for the chosen project, plus the candidates in the project's own folder that do not exist yet, so a person can create one. A read or write naming any other path is refused, and the allowed set is recomputed on the host for every request.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxmemory--memoryservice"></a>

### `ctx.memory` — `MemoryService`

The persistent workspace memory service. Registered as `ctx.memory`; all operations are anchored to a workspace cwd and are safe to call concurrently per entry (each write is one atomic file + one index rewrite).

```ts cordis-catalog
/**
 * List every entry, index order (oldest write first).
 * @param cwd - the workspace cwd memory is anchored to.
 * @returns the entries; empty when no memory exists yet.
 */
async list(cwd: string): Promise<MemoryEntry[]>

/**
 * Read one entry's full body.
 * @param cwd - the workspace cwd memory is anchored to.
 * @param id - the entry id from {@link list}.
 * @returns the entry text, or undefined when the id is unknown.
 */
async read(cwd: string, id: string): Promise<string | undefined>

/**
 * Write one entry: body file, then index line. Enforces the total-byte
 * budget by evicting oldest-indexed entries (never the one just written).
 * The summary becomes the index line and should carry the information the
 * model needs to decide whether to read the full body.
 * @param cwd - the workspace cwd memory is anchored to.
 * @param input - the entry content and source facts.
 * @returns the written entry.
 */
async write(cwd: string, input: { summary: string; content: string; sourceSession: string }): Promise<MemoryEntry>

/**
 * Delete one entry: its body file and its index line. Hand-written header and
 * foreign lines are kept, exactly as on write. Deleting an unknown id is a
 * no-op so a stale id from an old session cannot fail a later one.
 * @param cwd - the workspace cwd memory is anchored to.
 * @param id - the entry id from {@link list}.
 * @returns true when an entry was removed.
 */
async delete(cwd: string, id: string): Promise<boolean>
```

Source: [`packages/memory/memory/src/index.ts`](../../packages/memory/memory/src/index.ts)

<a id="ctxmemorycontroller--memorycontroller"></a>

### `ctx.memoryController` — `MemoryController`

Host service backing the generated `ctx.remote.memory` namespace.

```ts cordis-catalog
/**
 * List the instruction files of one project, or the user-global file alone.
 * @param request - the project's workspace, optional.
 * @returns the files in the order the agent gives them precedence, existing or not.
 */
@Remote async files(request: MemoryFilesRequest): Promise<MemoryFilesValue>

/**
 * Read one instruction file.
 * @param request - the project and the file's absolute path, as {@link files} listed it.
 * @returns the file's text.
 */
@Remote async read(request: MemoryReadRequest): Promise<MemoryReadValue>

/**
 * Write one instruction file, creating it when absent. The write lands in a
 * sibling temporary file first and is renamed into place, so a reader never
 * sees half a file.
 * @param request - the project, the file's absolute path, and the new text.
 * @returns the file as it now stands.
 */
@Remote async write(request: MemoryWriteRequest): Promise<MemoryFileValue>
```

Source: [`packages/api/capabilities-controller/src/memory.ts`](../../packages/api/capabilities-controller/src/memory.ts)
<!-- END GENERATED cordis-surface -->
