---
description: "The memory package group: the workspace-scoped markdown memory service and the model-facing memory tool with evidence-gated writes."
kind: "package-group"
---

# packages/memory

## Summary

The `memory/` group gives agents persistent, project-scoped memory across sessions: the byte-budgeted markdown storage service in `memory/` (`ctx.memory`, anchored to the session workspace's `.xlaunch/memory/`) and the model-facing `memory` tool in `tool-memory/` (`list`, `read`, `write`, `delete` plus its durable once-per-agent `<system-reminder>` catalog).

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

| Package | Role | ctx key |
|---|---|---|
| [`memory/`](memory/README.md) | `ctx.memory` service: byte-capped `MEMORY.md` index plus per-entry markdown files under `.xlaunch/memory/` | `ctx.memory` |
| [`tool-memory/`](tool-memory/README.md) | Model-facing `memory` tool and one-time durable catalog injection | registers on `ctx.tools` |

-----

<a id="related-documentation"></a>
## Related documentation

- [Memory subsystem](../../docs/subsystems/memory.md) — workspace scope, index preservation, byte eviction budget, and tool contracts.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
