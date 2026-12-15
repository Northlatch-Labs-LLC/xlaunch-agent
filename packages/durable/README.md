---
description: "The durable group map: crash-safe journal, admission, budget ledger, and checkpointer primitives."
kind: "package-group"
---

# packages/durable

## Summary

The `durable/` group owns `@xlaunch/durable`, the crash-safe persistence primitives (`Journal`, `ExactlyOnceLog`, `BudgetLedger`, `Checkpointer`) shared across host durability boundaries.

## Table of Contents

- [Packages](#packages)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

| Package | Role |
|---|---|
| [`durable/`](durable/README.md) | Append-only torn-tail journal, exactly-once admission, hard-ceiling budget ledger, and step checkpointer |

-----

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
