# Mission: arena-v1

**Objective:** Deliver the operator's Arena — a workspace tab where subagent personas compete in staged rounds on a product/development brief (angles → cross-critique → winner writes the exact plan), with operator watch and intervene controls, live in this harness, on the existing subagent/workbench/memory primitives.

**Operator:** you · **Value:** a better-chosen plan per brief (competition + adversarial critique before commitment), a visible refereeing surface, and a memory of refusals (which angles lost and why) compounding across sessions.

**Success criteria:**
1. New packages typecheck, pass their specs, and `pnpm run test:gui` stays green (same single known pre-existing failure allowed).
2. An Arena tool appears in the workbench: start a match from a brief, watch rounds progress live (angles → critique → final), steer or kill a competitor, and the operator judges the winner.
3. The winning plan and the rejected angles-with-reasons land in workspace memory (or a session artifact) at match end.
4. REAL-composition test: host arena service booted through a real composition; match lifecycle asserts on model-visible/durable output.
5. e2e smoke where the assembled UI exposes the tool (browser lane single-spec, replay mode).

**Constraints:** No new model-visible tool in the shipped default preset without operator sign-off (this v1 ships the workbench surface + host service; the agent-facing arena tool is a follow-up gated on your use of v1). Reuses `ctx.subagents` providers only — no new spawn machinery. Budget: ≤ 8 steps · ~6h · hard stop 2x.

**Assumptions:** (risks if wrong) `ctx.subagents.startContinuable` from a non-tool host context supports persona instructions per child (verify step 2 — beta.2 release notes say workflow `instructions` exists, and `AgentOptions` carries them); the workbench `visible` prop reaches the tool while the details panel is closed (verify against WorkbenchPanel); memory tool writes are host-side only (arena writes artifacts itself).

**Out of scope:** LLM judging (operator is the judge); auto-scheduling of matches; multi-workspace broadcast; shipping a default-preset model tool.

## Steps

| # | Step | Owner | Depends | Deliverable contract | Gate | Risk / rollback |
|---|------|-------|---------|----------------------|------|-----------------|
| 1 | Plan + seam survey (this file) | lead | — | PLAN.md committed | Operator has read it | — |
| 2 | Host arena service package `packages/subagent/arena/`: match state machine (idle → angles → critique → final → done), persona roster (contrarian, minimalist, maximalist, risk-first, budget), subagent fan-out via the configured provider, JSON results per round | lead | 1 | Package skeleton + service class with pure reducer specs | Unit specs green; `pnpm run typecheck` | New pkg revert |
| 3 | Remote seam + wiring: register `ctx.arena` service, Remote method surface (`start/brief`, `state`, `steer`, `kill`, `advance`, `commit`), session artifact write at match end | lead | 2 | Service registered in a test REAL composition; artifact writer spec | Composition test asserts lifecycle end-to-end with a fake provider | Revert wiring |
| 4 | Client package `packages/client/ui-workbench-arena/`: workbench tool tab (roster cards, round timeline, live state via Remote), operator controls (advance/steer/kill/pick-winner), locale en/zh | lead | 3 | Tab renders in Storybook-style spec; controls call Remote via callbacks | Component spec green; i18n verify passes | Revert package |
| 5 | Registration surfaces: tsconfig.client aggregate, web-app cordis.patch.yml row + package.json dep, bundle rebuild | lead | 4 | `pnpm --filter @xlaunch/client-ui-workbench-arena bundle` artifact + web-app rows | verify-client-packages green; built dist serves the tab | Remove rows |
| 6 | Gates: typecheck, test:gui, targeted e2e (assembled boot picks up the new tab in replay mode) | lead | 5 | All green output captured in journal | Exact commands exit 0 (test:gui allows the one known fail) | Fix-forward |
| 7 | Live delivery: run one real match end-to-end inside this session's harness (dynamic Cordis plugin bridging is NOT used — the packages land in the tree; live run uses the built web dist refreshed) | lead | 6 | Match transcript + memory artifact in journal | Operator watches it happen | n/a |
| 7b | **Operator gate:** watch the live match, try steer/kill, judge the winner, say whether v1 lands | **operator** | 7 | Your verdict recorded | Your word | v1 stays unreleased to presets |
| 8 | Retro + memory entry: what shipped, what the next increment is (model-facing tool, scheduling) | lead | 7b | Retro file + workspace memory | Files exist | — |

## Out of scope
- LLM-as-judge, auto-advance, persistent leaderboards.
- Any default-preset model-visible tool (operator gate later).
- Windows/Linux arena packaging concerns beyond what the workbench already does.
