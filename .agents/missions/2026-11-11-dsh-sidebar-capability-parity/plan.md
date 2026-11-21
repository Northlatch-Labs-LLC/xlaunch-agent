# Mission: dsh-sidebar-capability-parity

**Objective:** Produce a release-grade capability-parity contract between the DeepSeek Harness (DSH) web sidebar ecosystem and the Xlaunch agent harness, so the next Xlaunch harness upgrade/release ships the same exact capability set — function by function, not by headline.
**Operator:** Northlatch Labs operator · **Value:** Xlaunch cannot claim "most advanced harness" while DSH ships capabilities Xlaunch lacks; parity closes the product gap and turns each gap into a release-scoped work item with a named owner and verification gate.
**Success criteria:**
1. DSH sidebar capability inventory is complete and cited: every capability exposed by DSH core's web sidebar/rightbar plus every community sidebar plugin (better-sidebar, advanced-sidebar, codex-ui, cursorlike-sidebar, dsh-sidebar) is enumerated with its user-visible behavior, service/API surface, model-tool surface, persistence behavior, and version floor.
2. Xlaunch current-state inventory is complete and cited at file/line level: sidebar, rail, workbench/right-rail, workspace/session tree, settings, plugins, and every adjacent capability Xlaunch already ships (browser, subagent, jobs, schedule, trajectory).
3. A parity matrix classifies every DSH capability as `parity`, `partial`, `gap`, or `xlaunch-superior` — with the Xlaunch implementation path named for every non-parity row.
4. The modernization plan specifies complete, named functions (exact package, slot, service contract, tool name/schema, IPC/remote namespace, persistence key, test file) for every gap, in dependency order, with rollback and release-train placement.
5. A release-contract document defines the capability-lock mechanism (manifest + CI parity gate) that proves a future Xlaunch harness release did not drop a DSH-parity capability.
**Constraints:** No publish/deploy/tag actions in this mission (operator-gated later). No placeholders, no "to be determined", no unchecked caveat placeholders — each row is either implemented, scheduled with a named function, or explicitly rejected with a recorded reason. Evidence, not assertion: every capability claim cites a fetched URL or a repo path/line.
**Assumptions:** (A1) "DSH" = DeepSeek Harness (`dsh`) — verified by the capability vocabulary matching the DeepSeek Harness plugin ecosystem; if wrong, the inventory must be re-cut. (A2) The target is the DSH **web** profile sidebar ecosystem, not the CLI/TUI. (A3) Xlaunch's canonical repo is `/Users/admin/Desktop/xlaunch-agent` on branch `main-release`.
**Budget:** ≤ 10 steps · ~90 min · ≤ 6 subagent dispatches — hard stop at 2x overage.

## Steps

| # | Step | Owner | Depends on | Deliverable contract | Gate | Risk / rollback |
|---|------|-------|------------|----------------------|------|-----------------|
| 1 | Scope DSH target + local evidence check | lead | — | `research/dsh-target-scope.md` naming the exact DSH surfaces in scope and the local-vs-remote evidence basis | Every surface has a URL or local path | Wrong target assumption → re-cut scope before inventory |
| 2 | Inventory DSH core web sidebar + rightbar capabilities | scout @ T1 | 1 | `research/dsh-core-sidebar.md` with per-capability function-level spec and citations | Every row cites a primary source | Missing rows found in merge → extend |
| 3 | Inventory DSH community sidebar plugins | scout @ T1 | 1 | `research/dsh-plugin-sidebar.md` covering better-sidebar, advanced-sidebar, codex-ui, cursorlike-sidebar, dsh-sidebar | Every plugin named has a cited capability list + version floor | Unavailable source → record URL + fetch failure evidence, do not infer |
| 4 | Inventory Xlaunch current sidebar + workbench state | scout @ T0/T1 | 1 | `research/xlaunch-current-sidebar.md` with package/slot/file/line citations | Every capability maps to a real file path | Scope drift → amend |
| 5 | Build parity matrix (DSH × Xlaunch) | analyst @ T2 | 2,3,4 | `research/parity-matrix.md` with classification + implementation path per row | 100% of DSH rows classified; no `TBD` | Ambiguity → classify conservatively as `gap` |
| 6 | Author modernization plan with complete functions | architect @ T2 | 5 | `PLAN-modernization.md` with exact package/slot/service/tool/IPC/persistence/test names per gap, dependency order, rollback, release-train placement | Every gap row has all named contracts filled | Incompleteness → analyst red-team pass |
| 7 | Define release capability-lock contract + CI gate design | architect @ T2 | 6 | `RELEASE-CONTRACT.md` + proposed parity-gate test design (files, fixtures, command) | Gate is implementable from the document alone | Overreach → split into owned follow-up item |
| 8 | Red-team + verification pass | critic @ T2 | 6,7 | `research/critic-review.md` listing every unsound claim, missing function, and unverifiable assertion, plus corrections | Critic findings resolved in PLAN/DELIVERY | Findings rejected → record rebuttal |
| 9 | Delivery package | lead | 8 | `DELIVERY.md`: outcome, exact capability ledger, implementation roadmap, runbook for the parity gate, rollback, metrics, limitations that are *evidenced* | Every success criterion traced to evidence | — |
| 10 | Retrospective | lead | 9 | `RETRO.md` + memory write of durable facts | Memory entry cites evidence paths | — |

## Out of scope
- Shipping the new Xlaunch sidebar code (execution phase starts only after operator accepts this plan).
- Publishing, tagging, npm release, or deployment.
- Modifying the DSH upstream projects.
- Any telemetry collection (doctrine §10.5).
