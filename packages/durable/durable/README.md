---
description: "Crash-safe durability primitives: an append-only journal with torn-tail recovery, an exactly-once admission boundary, a hard-ceiling budget ledger, and a step checkpointer — SIGKILL-chaos tested for zero lost work and zero duplicate side effects."
kind: "package-reference"
---

# @xlaunch/durable

## Summary

`xlaunch-durable` gives long-running agent work the one property a restart cannot take away: a record that survives the crash that interrupted it. Four primitives share one append-only journal: `Journal` (torn-tail recovery after a kill), `ExactlyOnceLog` (`admit(key)` is true only the first time), `BudgetLedger` (a hard ceiling no step may exceed, even across restarts), and `Checkpointer` (resume a multi-step operation from the last completed step). The W4 core is behind a flag-free seam: nothing here is optional at runtime, and nothing here is model-visible.

## Table of Contents

- [Use this package](#use-this-package)
- [Dev Note](#dev-note)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Mount the primitives a product needs directly; they are libraries, not plugins, and carry no Cordis row. `Journal` is the substrate the other three sit on, so every consumer opens a journal first:

```ts
import { Journal, ExactlyOnceLog, BudgetLedger, Checkpointer } from '@xlaunch/durable'

const dir = '/tmp/xlaunch-durable'
const journal = Journal.open(dir, () => {})      // recovers a torn tail on open
const admission = ExactlyOnceLog.open(dir)       // admit(key) once, ever
const budget = BudgetLedger.open(dir, 100_000)   // hard ceiling
const steps = Checkpointer.open(dir)             // resume from the last settled step
journal.close(); admission.close(); budget.close(); steps.close()
```

A step that is admitted, budgeted and checkpointed through these objects can be SIGKILLed at any point and resumed without re-running a side effect or overspending the ceiling — the invariant the test suite proves under chaos.

<a id="model-experience"></a>
## Dev Note

Every primitive is a plain class over the one `Journal`; none is a Cordis plugin, so there is no row to mount and no disposal to prove. Recovery happens on `Journal.open`, never in the background, which is what makes exactly-once and the budget ledger safe across a SIGKILL. Tests live in `tests/`.

## Model Experience

### Durability primitives

#### What the model sees

Nothing. This package registers no prompt section, tool, or event. Consumers decide whether a durability outcome (a refused step, a budget exhaustion) becomes model-visible text; the primitives only return results.

##### What a consumer may choose to surface

```markdown
Step refused: budget ceiling reached (admitted step 7 of 12, checkpointed).
```

#### Token effect

None. No model request carries anything from this package.

#### KV Cache effect

None. Nothing from this package enters a prompt, so there is no prefix to cache or invalidate.

##### Prefix after a durability call

```markdown
(unchanged — no prefix content is added or altered)
```

## Known Limitations and Deferred Work

- One journal per directory, one process: there is no cross-machine or multi-process coordination; two writers on one journal is unsupported and not detected.
- The budget ledger counts what its caller reports; it cannot measure tokens itself, so a consumer that under-reports spends more than the ceiling records.
- The checkpointer resumes from the last settled step; a side effect that completed but was not checkpointed before the kill can run twice. Checkpoint immediately after a side effect, not before.
