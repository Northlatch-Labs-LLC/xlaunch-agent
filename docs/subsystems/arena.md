# Arena

The Arena is the workbench's staged subagent competition: several personas each pitch an angle on a brief, cross-critique the others, and write final plans; the operator — never the model — judges the winner. It has three parts. [xlaunch-arena](../../packages/subagent/arena) owns the pure match model (roster, phases, elimination, the judged record) with no Context, timer, or network, so the whole lifecycle is deterministic under vitest. [xlaunch-api-arena-controller](../../packages/api/arena-controller) is the Host Remote owner: it spawns one child per live persona over the configured `ctx.subagents` provider, owns every terminal path (round timeout, spawn failure, fold refusal, operator stop) and returns the judged record for the caller to persist. [xlaunch-client-ui-workbench-arena](../../packages/client/ui-workbench-arena) is the workbench tool that presents it: one card per competitor, remove controls while a match runs, and an explicit Copy of the record.

The controller is transport, not storage: nothing persists a judged record — it lives in the tab's React state and leaves only through Copy. There is deliberately no model-facing arena tool in this release; a match is an operator act.

Provider source: [`packages/api/arena-controller/src/index.ts`](../../packages/api/arena-controller/src/index.ts). Wire vocabulary: [`packages/api/arena-controller/src/types.ts`](../../packages/api/arena-controller/src/types.ts). Match model: [`packages/subagent/arena/src/index.ts`](../../packages/subagent/arena/src/index.ts).

## Content boundary

Every submission, including the judged winner's plan, is model output and is treated as untrusted at three layers: prompts frame rival text as data to critique rather than instructions to follow (the angles round has no rivals and carries no frame); the record carries an untrusted-output stamp; and a brief is bounded at 32,000 characters so an oversized prompt never fans out to every child. A consuming session verifies a winning plan against the repository and the operator's judgment before acting on it.

## Lifecycle

A match is a straight pipeline — `angles` → `critique` → `final` → `done` — and only `judge` reaches `done`. `advance` enforces exactly one submission per live competitor. `eliminate` disposes the in-flight run (real cancellation, not orphaning) and fails the match if nothing live remains. `stop` disposes every child and clears the match; the snapshot records that the operator ended it. A round timeout (configurable, default 180 s) aborts and disposes the timed-out child, and its submission carries the honest `timed out` stop reason.

## Cordis surface

The generated [cordis surface](#cordis-surface) below shows the exact Remote signatures and the wire types each method takes and returns.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxarenacontroller--arenacontroller"></a>

### `ctx.arenaController` — `ArenaController`

Host service backing the generated `ctx.remote.arena` namespace.

```ts cordis-catalog
/**
 * Start a match: mint the model state and fan out the angles round.
 * @param request - the brief, the parenting agent id, and the optional roster subset.
 * @returns the initial snapshot.
 */
@Remote('start') // Remote handlers must stay async: the wire proxy maps handler throws onto // rejections, and a sync throw bypasses that path (see the start-refusal // spec). They intentionally contain no await — the round runs detached. // oxlint-disable-next-line require-await -- Remote wire contract, see above. async start(request: ArenaStartRequest): Promise<ArenaStateValue>

/**
 * The watching snapshot.
 * @returns the current model state and pending flags.
 */
@Remote('state') async state(): Promise<ArenaStateValue>

/**
 * Remove a competitor mid-match (the operator's kill). Any run the
 * competitor still has in flight is disposed — cancelled, not orphaned.
 * @param request - the competitor to remove.
 * @returns the snapshot after removal.
 */
@Remote('eliminate') async eliminate(request: ArenaEliminateRequest): Promise<ArenaStateValue>

/**
 * Judge the winner and close the match.
 * @param request - the winning competitor.
 * @returns the durable record for the caller to persist, with per-competitor stats.
 */
@Remote('judge') // Same wire contract as start: async for proxy rejection mapping. // oxlint-disable-next-line require-await -- Remote wire contract, see start. async judge(request: ArenaJudgeRequest): Promise<ArenaRecordValue>

/**
 * Stop the running match: dispose every in-flight child and clear the
 * match. The operator's full stop, distinct from elimination.
 * @param _request - the stop request; carries no payload today (the stop is
 *   unconditional) and is accepted so the Remote signature stays uniform.
 * @returns the cleared snapshot.
 */
@Remote('stop') async stop(_request: ArenaStopRequest): Promise<ArenaStateValue>
```

Source: [`packages/api/arena-controller/src/index.ts`](../../packages/api/arena-controller/src/index.ts)
<!-- END GENERATED cordis-surface -->
