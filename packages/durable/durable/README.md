---
description: "Crash-safe durability primitives: append-only journal with torn-tail recovery, exactly-once admission, and a hard-ceiling budget ledger."
kind: "package-reference"
---

# @xlaunch/durable

## Summary

`@xlaunch/durable` provides the crash-safety primitives a long-running workflow needs to survive a kill -9 and resume without duplicating side effects or re-granting budget. Four composable pieces share one append-only, fsync-before-return journal: the `Journal` itself (torn-tail recovery yields whole entries or nothing), `ExactlyOnceLog` (an `admit(key)` that is durable before it answers), `BudgetLedger` (a hard ceiling that rejects — never queues — over-ceiling spends), and `Checkpointer` (`runOnce` replays a recorded outcome instead of re-executing a completed step). The package has no runtime dependencies; every guarantee is built from file primitives, and state survives restarts by journal replay.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Dev Note](#dev-note)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Mount this package when a workflow step must survive process death: an admitted delivery stays admitted, a completed step replays its recorded outcome, and a budget ceiling enforced before the crash is still enforced after it. Every primitive writes through the same journal discipline — an entry is durable the moment the call returns, and recovery on open truncates any torn tail so a partial entry never replays.

### Minimal configuration

Each primitive is constructed over its own journal file and used directly; there is no plugin row or composition step.

```ts
import { Journal, ExactlyOnceLog, BudgetLedger, Checkpointer } from '@xlaunch/durable'

const journal = await Journal.open('.work/journal.jsonl')
const once = new ExactlyOnceLog(journal)
if (await once.admit(`delivery:${id}`)) {
  await handleDelivery(id) // runs at most once per key, across restarts
}
```

### What each primitive guarantees

- **`Journal`** — append-only JSON-lines with fsync-before-return; replay on open truncates the first non-committed tail, so recovery yields either the whole entry or nothing.
- **`ExactlyOnceLog`** — `admit(key)` returns true exactly once per key for the life of the journal; the admission is durable before the answer is returned.
- **`BudgetLedger`** — every accepted spend is durable before `spend` returns; an over-ceiling spend is rejected without mutation, and a reached ceiling stays reached across restarts.
- **`Checkpointer`** — `runOnce(stepKey, execute)` executes a step at most once per recorded outcome and replays the recorded outcome for every later call; a step begun but never completed re-executes on resume.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

### Design concept

All four primitives reduce to one discipline: append the record, fsync it, then act on it. Order is the guarantee — a caller never observes an effect whose durable record does not already exist, and recovery replays exactly the records that committed. The journal's commit rule is structural: a line is committed if and only if it terminates with a newline and carries the expected sequence number, so torn-tail detection needs no checksum pass.

### Source map

- [`src/journal.ts`](src/journal.ts) — append-only write-ahead journal, fsync appends, torn-tail recovery on open.
- [`src/exactly-once.ts`](src/exactly-once.ts) — durable admission boundary over the journal.
- [`src/budget.ts`](src/budget.ts) — hard-ceiling spend ledger; rejects over-ceiling spends without mutation.
- [`src/checkpoint.ts`](src/checkpoint.ts) — step-level checkpoint/replay; begun-but-unfinished steps re-execute on resume.

-----

<a id="further-exploration"></a>
## Further Exploration

- [`tests/durable.spec.ts`](tests/durable.spec.ts) — end-to-end guarantees for each primitive.
- [`tests/chaos-child.mts`](tests/chaos-child.mts) — kill-mid-append chaos harness backing the torn-tail recovery claim.
- [`tests/checkpoint.spec.ts`](tests/checkpoint.spec.ts) — checkpoint replay across restart scenarios.

-----

<a id="dev-note"></a>
## Dev Note

The journal's commit rule is structural, not checksummed: a line is committed if and only if it terminates with a newline and carries the expected sequence number. Torn-tail recovery and the exactly-once, budget, and checkpoint guarantees above all reduce to that single rule; `tests/chaos-child.mts` exercises it by killing the writer mid-append.

## Model Experience

None, as this package provides file-backed durability primitives and registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

These limits define what file-primitive durability provides. They are current package constraints, not a task backlog.

- **Single journal file per primitive** — there is no segmentation or rotation; a journal grows until its owning workflow archives it.
- **`admit` answers durability, not effect completion** — admission is durable the moment it returns; pairing with `Checkpointer.runOnce` is the composition that makes the side effect itself exactly-once.
- **No cross-process locking** — two processes opening the same journal concurrently are not coordinated; ownership of a journal file belongs to one process at a time.
