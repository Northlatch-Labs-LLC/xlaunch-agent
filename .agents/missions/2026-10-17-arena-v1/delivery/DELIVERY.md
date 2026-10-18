# Arena v1 — Delivery

**Outcome:** the Arena ships in the workspace tree at commit `619d90c` — a workbench tab where five subagent personas (Contrarian, Minimalist, Maximalist, Risk-first, Budget) compete on an operator's brief in staged rounds: angles → cross-critique → the finalists' exact development plans, resting for the operator's judgment. The judged record names the winner's plan and every refused angle with the critique it received — the artifact later sessions learn from.

## What is built

| Piece | Package | Evidence |
|---|---|---|
| Pure match model (roster, rounds, judging, elimination, durable record) | `@xlaunch/arena` | 8/8 specs |
| Host controller (arena Remote namespace, persona fan-out over `ctx.subagents`, round folding, kill-race safety) | `@xlaunch/api-arena-controller` | 5/5 REAL-composition specs |
| Workbench tab (brief form, roster cards, remove controls, judge-at-final, record surface, visible-gated poll) | `@xlaunch/client-ui-workbench-arena` | 5/5 component specs |
| Assembled boot carries the tab end to end | `apps/web/tests/workbench-arena.e2e.ts` | 1/1 e2e |

Full gate board at delivery: build green (230 client artifacts recorded), `test:gui` 4,283 passed (1 pre-existing win32 failure, documented), `built-boot` e2e 2/2, typecheck clean.

## How to use it (operator runbook)

1. Run a harness built from `main-release` ≥ `619d90c` (the next DMG after 0.3.0-beta.4, or a source `xlaunch web` from this checkout).
2. Open the Workbench (edge toggle, right side) → **Arena** tab.
3. Paste a brief (what should the competitors plan?), press **Start match**. Five children spawn, one per persona.
4. Watch the rounds: each card shows its persona's latest submission; `working` marks in-flight rounds.
5. Intervene any time: **Remove** kills a competitor mid-match (the fold drops it safely — raced kills are handled).
6. At **Final plans**, read the plans, pick one, press **Judge winner** on its card.
7. The record (winner's plan + every refused angle with reasons) appears in the brief-form view — focus the textarea to copy it into workspace memory or hand it to an agent.

## Limitations (honest)

- v1 competes the fixed five-persona roster; configurable rosters wait for real demand.
- Poll-based watching (1.5 s); a push channel rides on Remote stream-mode work.
- The parent agent is bound at start; per-session agent derivation is future work (README documents it).
- No model-facing arena tool yet — deliberately operator-gated before agents can start matches.

## Rollback

Three commits (`d85a71b`, `c4faf48`, `619d90c`) are additive packages plus registration rows; `git revert` of the range removes the feature cleanly. No data, no migrations.

## Next moves

1. Operator verdict on v1 in a live match (this is the mission's step 7b).
2. If it lands: the model-facing arena tool (gated), match records into workspace memory automatically, and the Arena mission retro.
