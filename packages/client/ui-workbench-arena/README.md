# @xlaunch/client-ui-workbench-arena

Arena tool: one workbench tab where subagent personas compete on a brief
(angles → cross-critique → the winner's exact plan) under the operator's eye.

The tool is pure presentation over the `arena` Remote namespace: it polls the
match snapshot, renders one card per competitor with the latest submission,
offers remove controls while a match runs, and a judge control at the final
round. The judged record (winning plan plus every refused angle) is surfaced
for the operator to persist to workspace memory or hand to an agent.

## Model Experience

Model-visible surface: none. The Arena is an operator surface in v1; a
model-facing arena tool is a follow-up gated on operator sign-off.

## Known Limitations and Deferred Work

- Poll-based watching (1.5s). A push channel rides on the Remote stream-mode
  work when that lands.
- The parent agent id is passed by the caller as `current` in v1; deriving the
  watching session's agent id belongs to the workbench owner-props work.
