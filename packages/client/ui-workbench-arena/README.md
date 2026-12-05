---
description: "Arena workbench tool: one tab where subagent personas compete on a brief (angles, cross-critique, the winner's exact plan), presented over the arena Remote with per-competitor cards, remove controls, and an explicit Copy of the record."
kind: "package-reference"
---

# @xlaunch/client-ui-workbench-arena

## Summary

`xlaunch-client-ui-workbench-arena` is the browser tool that puts staged subagent competition on the workbench strip. It is pure presentation over the `arena` Remote namespace: one card per competitor, the latest submission, honest stats, remove controls while a match runs, and a Copy button for the judged record.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package


The tool is pure presentation over the `arena` Remote namespace: it polls the match snapshot, renders one card per competitor with the latest submission and an honest stats line (rounds · chars), offers remove controls while a match runs, a stop control for the whole match, and a judge control at the final round — with a visible hint while judging is still locked. The start form picks the roster subset through persona chips. The judged record (winning plan plus every refused angle) is copied through an **explicit** Copy control — never on focus — for the operator to persist to workspace memory or hand to an agent. A match that ends without a judge (spawn failure, fold refusal, or a stop) surfaces in a `role=alert` failure banner; the record stamps itself as untrusted model output.

## Dev Note

The tool owns no state beyond the poll timer and the selected match; every fact it shows comes from the `arena` Remote snapshot, so a controller change needs no UI change. The judged record is React state only — persistence is deliberately the caller's job (see Known Limitations). Specs live in `tests/arena-tool.client.spec.tsx`.

## Model Experience

### Arena surfaces

#### What the model sees

Nothing. The Arena is an operator surface in v1; a model-facing arena tool is a follow-up gated on operator sign-off. The tab's cards, controls and Copy button never enter a model request.

##### Record as copied by the operator

```markdown
> **Untrusted model output.** Winner: minimalist — <plan text>
```

#### Token effect

None for the parent session; each competitor is a child session metered by the subagent seam.

#### KV Cache effect

None. The tool renders into the workbench DOM and touches no request prefix.

## Known Limitations and Deferred Work

- Poll-based watching (1.5s). A push channel rides on the Remote stream-mode work when that lands.
- The parent agent id is passed by the caller as `current` in v1; deriving the watching session's agent id belongs to the workbench owner-props work.
- Stats are characters, not tokens or cost: the wire carries no usage seam, so the line stays labeled in chars until `SubagentResult` grows usage fields.
