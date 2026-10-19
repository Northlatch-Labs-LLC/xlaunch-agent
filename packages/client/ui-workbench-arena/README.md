# @xlaunch/client-ui-workbench-arena

Arena tool: one workbench tab where subagent personas compete on a brief
(angles → cross-critique → the winner's exact plan) under the operator's eye.

The tool is pure presentation over the `arena` Remote namespace: it polls the
match snapshot, renders one card per competitor with the latest submission and
an honest stats line (rounds · chars), offers remove controls while a match
runs, a stop control for the whole match, and a judge control at the final
round — with a visible hint while judging is still locked. The start form
picks the roster subset through persona chips. The judged record (winning plan
plus every refused angle) is copied through an **explicit** Copy control —
never on focus — for the operator to persist to workspace memory or hand to an
agent. A match that ends without a judge (spawn failure, fold refusal, or a
stop) surfaces in a `role=alert` failure banner; the record stamps itself as
untrusted model output.

## Model Experience

Model-visible surface: none. The Arena is an operator surface in v1; a
model-facing arena tool is a follow-up gated on operator sign-off.

## Known Limitations and Deferred Work

- Poll-based watching (1.5s). A push channel rides on the Remote stream-mode
  work when that lands.
- The parent agent id is passed by the caller as `current` in v1; deriving the
  watching session's agent id belongs to the workbench owner-props work.
- Stats are characters, not tokens or cost: the wire carries no usage seam, so
  the line stays labeled in chars until `SubagentResult` grows usage fields.
