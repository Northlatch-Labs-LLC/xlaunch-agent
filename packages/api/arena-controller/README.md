# @xlaunch/api-arena-controller

Host Arena Remote owner: the workbench tab's door onto staged subagent
competition.

One controller instance owns the current match. `start` spawns one child per
persona through the configured `ctx.subagents` provider (the same registry the
delegation tool uses — no new spawn machinery), `state` returns the pure model
snapshot plus per-competitor liveness, `eliminate` removes a competitor, and
`judge` closes the match and returns the durable record markdown for the
caller to persist (the workspace memory tool or a session artifact — the
controller stays transport, not storage).

## Model Experience

Model-visible surface: none in v1. The Arena ships as an operator surface; a
model-facing arena tool is a follow-up gated on operator sign-off.

## Layout

- `src/index.ts` — the Remote controller and its wire types.
- `tests/arena-controller.spec.ts` — lifecycle over a fake provider through a
  real composition.

## Known Limitations and Deferred Work

- One match at a time per controller; concurrent matches wait for real demand.
- Round fan-out is all-live-competitors-in-parallel; no per-round model tiering
  yet (the model-selection policy work owns that seam).
