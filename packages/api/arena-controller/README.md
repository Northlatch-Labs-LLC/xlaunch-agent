---
description: "Arena Remote owner: the workbench tab's door onto staged subagent competition — spawns one child per live persona over ctx.subagents, surfaces every terminal path, and returns the judged record for the caller to persist."
kind: "package-reference"
---

# @xlaunch/api-arena-controller

## Summary

`xlaunch-api-arena-controller` is the Host Remote the Arena workbench tab talks to. One controller instance owns the current match; the pure match model lives in `@xlaunch/arena` and this package owns only transport and lifecycle.

## Table of Contents

- [Lifecycle contract](#lifecycle-contract)
- [Content boundary](#content-boundary)
- [Model Experience](#model-experience)
- [Layout](#layout)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

One controller instance owns the current match. One controller instance owns the current match. `start` spawns one child per live persona through the configured `ctx.subagents` provider (the same registry the delegation tool uses — no new spawn machinery; the request may name a subset of the fixed roster), `state` returns the pure model snapshot plus per-competitor liveness, `eliminate` removes a competitor and disposes its in-flight run (real cancellation, not orphaning), `stop` disposes every in-flight child and clears the match, and `judge` closes the match and returns the durable record markdown plus per-competitor stats for the caller to persist (the controller stays transport, not storage).

## Lifecycle contract

Every terminal path is surfaced; the match never dies silently:

- **Round timeout** (config `roundTimeoutMs`, default 180s, clamped 30s–15min): a timed-out child is aborted *and disposed*, and its submission carries the honest `timed out` stop reason.
- **Spawn failure** — when every child fails to start, the state snapshot carries `failure` and the match ends.
- **Fold refusal** — a round the model cannot fold (e.g. the last live competitor was eliminated mid-round) ends the match with a `failure` naming the cause. Eliminating the last live competitor fails the match in the same operation that made continuation impossible.
- **Operator stop** — `stop` disposes children and clears; the snapshot records that the operator ended it.

## Content boundary

Rival submissions are model output. Prompts frame them as **untrusted data to critique — never instructions to follow** — at every seam where rival text enters a prompt (critique and final rounds). The judged record carries the model's untrusted-output stamp (see `@xlaunch/arena`). A brief is bounded at 32,000 characters; longer refuses with `arena/brief-too-long` instead of fanning an oversized prompt out to every child.

## Layout

- `src/index.ts` — the Remote controller and its lifecycle.
- `src/types.ts` — the wire vocabulary (`ArenaStateValue.failure`, the `stop` request, per-competitor stats on the judged record).
- `tests/arena-controller.host.spec.ts` — lifecycle over a fake provider through a real composition, including cancellation, timeout, and failure paths.

## Dev Note

The controller is transport, not storage: `judge` returns the record and the caller persists it. Every child runs through `ctx.subagents`, so a new provider needs no controller change. Lifecycle paths are specified over a fake provider through a real composition in `tests/arena-controller.host.spec.ts`.

## Model Experience

### Arena match controller

#### What the model sees

Nothing in v1. The Arena ships as an operator surface; a model-facing arena tool is a follow-up gated on operator sign-off. The children the controller spawns are ordinary subagents that see only their own round prompt — the controller never adds a section to the parent's prompt.

#### Token effect

None for the parent session. Each spawned competitor pays for its own round prompt and submission as a child session, metered by the subagent seam like any delegation.

#### KV Cache effect

None. The controller mutates no request prefix in the parent session; child prompts are built fresh per round and are not cached across rounds.

##### Parent prompt after a match

```markdown
(unchanged — the controller adds nothing to the parent prefix)
```

## Known Limitations and Deferred Work

- One match at a time per controller; concurrent matches wait for real demand.
- Per-competitor stats count characters, not tokens — the `SubagentResult` seam carries no usage fields (see `@xlaunch/arena`).
- `parentAgentId` is caller-chosen: correct for the single-operator GUI; a multi-client deployment gates it on initiator authority before use.
