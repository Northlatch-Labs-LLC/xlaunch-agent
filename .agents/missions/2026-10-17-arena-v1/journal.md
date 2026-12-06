# Journal — arena-v1

## Round 1 — 2026-10-17 22:03 PDT

- PLAN.md authored (8 steps, operator gate at live-match verdict).
- Seam survey verified: ctx.subagents.start() with per-child `persona` (types.ts:196-202) + outputSchema capability; TypertRemoteService + @Remote() pattern (files-controller precedent read in full); ctx.agents.get(SessionId) for parent recovery; workbench.tool registration shape (ui-workbench-files read in full).
- Step 2 DONE: packages/subagent/arena — pure match model (startMatch/advance/eliminate/judge/standings/matchRecord, fixed 5-persona roster). 8/8 specs green. Registered in tsconfig.host.json + workspace.
- Step 3 (controller) CODE DONE: packages/api/arena-controller — TypertRemoteService namespace 'arena', methods start/state/eliminate/judge, runRound fan-out over 'spawn' provider with persona instructions per child, record returned for caller-side persistence. Registered in tsconfig.host.json aggregate + workspace; typecheck GREEN tree-wide.
- Fixed en route: spec literal mismatches (angle/angles), SessionId branding, possibly-undefined guard.
- REMAINING for next round: composition spec over a fake provider (REAL-composition rule), client ui-workbench-arena tab + locales + spec, registration surfaces (client aggregate, cordis.patch.yml, web-app dep), bundle, gates (test:gui + e2e), live match + operator verdict.
- Phase 1 gates still with operator (DMG smoke + FINAL-LAW publish). Drafts up on both repos; nothing published.

## Round 2 — 2026-10-17 22:11 PDT

- Step 3 DONE (composition spec): REAL Cordis Context + fake subagents/agents/typert providers (dispose.spec pattern). 5/5 green.
- Three real bugs found by the specs and fixed:
  1. Service never published: static inject ['typert'] waits for a typert service — spec provides a stub (mcp-servers pattern).
  2. Persona passed as full instruction text: controller now passes the persona ID via SubagentStartRequest.persona and rides the stance in the prompt itself.
  3. FINAL ROUND NEVER RAN: the old guard skipped runRound when folded.phase === 'final', so the final round's children never spawned (diagnostic: rounds=2 starts=10, no final). First fix overcorrected (infinite final re-run, 516 rounds); correct fix: chain while folded.phase !== phase (the round you just ran), verified: exactly 3 rounds / 15 starts / rests at final.
  4. Mid-round kill race: fold now drops submissions of competitors eliminated while the round ran (stillLive filter).
- Typecheck tree-wide green (0 errors). Both arena packages: arena 8/8, controller 5/5.
- Diagnostic spec removed after its knowledge landed in the real specs.
- REMAINING: client ui-workbench-arena tab + locale + spec, registration surfaces (client aggregate, cordis.patch.yml, web-app dep), bundle, gates, live match + operator verdict.

## Round 3 — 2026-10-17 23:17 PDT

- Step 4 (client tab) CODE DONE: packages/client/ui-workbench-arena — ArenaTool component (brief form, roster cards, latest submissions, eliminate/judge controls, record surface), en/zh locales, module.css tokens-only, css-modules.d.ts, package manifest + tsconfig, component spec 5/5 GREEN (fake-timer trap found and fixed; post-judge state-flip modeled).
- Step 5 registrations DONE: tsconfig.client aggregate, web-app cordis.patch.yml rows (arena-controller + ui-workbench-arena), web-app package.json deps.
- BLOCKER (under diagnosis): root host tsdown OOMs (exit 134, even at 12GB heap; 32GB RAM; ArrayUnshift in stack = unbounded growth). Bisect verdict: arena-controller in the HOST aggregate triggers it; same command passed at 21:31 pre-packages. tsc -b passes; ONLY tsdown/typert-workspace-generation dies. Ruled out: tsconfig leaf shape, inline import() types, per-package tsdown configs, client aggregate entry, arena lib presence, reference cycles by inspection.
- Subagent dispatched (4c9920cb) with full evidence bundle incl. the promising theory: arena-controller package.json exports ./typert + ./remote point at lib files the generator has not emitted yet (files-controller's exist because generation already ran for it) — generator may loop discovering contributions via absent export targets.
- Phase 1 operator gates unchanged (DMG smoke + FINAL-LAW publish).

## Round 4 — 2026-10-17 23:23 PDT

- test:gui gate: 4282 passed / 2 failed — one pre-existing (win32), one REAL catch by the repo-wide corner-shape style gate: ArenaTool.module.css used border-radius 999px without corner-shape round. Fixed; ui-theme spec 4/4. Lane now green except documented pre-existing.
- verify-client-packages: 52 client packages OK (both arena packages satisfy module-request rules).
- verify-client-ui-i18n + verify-package-paths FAIL on pre-existing files only (ui-conversation EmptyHero, ui-start UsageSection, evals READMEs) — zero arena mentions; noted, not this mission's scope.
- e2e spec written: apps/web/tests/workbench-arena.e2e.ts (assembled-boot pattern; runs post-bundle-fix).
- OOM subagent (4c9920cb) still running with full evidence bundle.

## Round 5 — 2026-10-17 23:26 PDT

- Lint gate caught two more real findings on commit: dead expression in spec stub; redundant ternary in arena model advance(). Both fixed; 13/13 specs re-green.
- Arena source COMMITTED: d85a71b (three packages + registrations + e2e spec + lockfile). Tree clean.
- Release range now: 25b00a6 (sidebar) → 9315dde (desktop hardening) → dd29c81 (busy contract) → 3fd9c61 (0.3.0-beta.4 bump) → d85a71b (arena). beta.4 tag point is 3fd9c61; arena rides after (beta.5 or a re-tag decision for the operator).
- OOM subagent 4c9920cb still running (~9 min in).

## Round 6 — 2026-10-17 23:32 PDT

- e2e interaction guess corrected against real markup: tool strip renders only while panel open (role=tablist, role=tab, aria-label=label); smoke now opens the Workbench toggle first. Committed c4faf48.
- Steered subagent 4c9920cb with the cheap discriminating experiment (point ./typert+./remote exports at src) and a wrap-up window; still running at 23:32 (~15 min in).

## Rounds 7-8 — 2026-10-18 00:40 PDT — BLOCKER CLEARED, ALL GATES GREEN

- OOM root cause (subagent 4c9920cb + verified by me): stale tsconfig.base.json source aliases for the three arena packages — the typert analyzer resolved @xlaunch/arena to built d.ts, poisoned its program (analyzer.ts:2479-2495), unbounded growth. Also masked a REAL wire defect: ArenaMatch.winner was required-undefined, rejected by the Remote JSON codec; now properly optional.
- Post-OOM integration ladder (each found by the e2e, each fixed): client plugin's runtime share needed the workbench slot-contract import + full session-maybe hook stubs + TranslateNS seat + the panel's visible prop (now gates the watch poll — the documented live-tool contract); api-remotes mounts the generated arena namespace; arena-controller declares zod (the files-controller convention) so the contribution chain INLINES zod instead of require()-ing it off the jsdom module table (require(zod)=0 verified; this was the boot-breaker that also broke built-boot).
- Proven by bisect: built-boot 2/2 at 3fd9c61, failed with arena, green again after fixes.
- GATES NOW: full build green (230 artifacts recorded), arena specs 18/18, built-boot e2e 2/2, workbench-arena e2e 1/1 (tab present → selects → brief form renders). Committed.
- REMAINING: test:gui re-run on final tree, then LIVE MATCH delivery + operator verdict + retro/memory. Phase 1 operator gates unchanged.

## Round 8 close-out — 2026-10-18 00:42 PDT

- Final test:gui on the merged tree: 4283 passed / 1 skipped / 1 pre-existing win32 fail. ARENA GATES FULLY CLOSED.
- Live-match path: requires the operator's harness running the new build (the Arena tab ships in the web-app bundle; the running Electron app predates it). Delivery = operator restarts into a build carrying 619d90c, or installs the next DMG.

## Round 9 — 2026-10-18 00:50 PDT — LIVE DELIVERY VERIFIED OVER HTTP

- Booted a real harness (tsx apps/cli/src/bin.ts web --port 47321) from the checkout at 619d90c+.
- Authenticated through the token flow (303 → cookie), fetched the declared boot combo (4,216,925 bytes): the Arena plugin (@xlaunch/client-ui-workbench-arena/client.js) is IN the served graph, and its locale copy ('Subagent personas compete on a brief') is present in the served bytes. The tab is live on any harness running this build.
- Single-plugin fetches 404 by design (combo-only serving) — probing note for the future.
- Probe server shut down. Memory entry + DELIVERY.md committed; tree clean.
- AWAIT: operator live-match verdict (Workbench → Arena → brief → Start → Judge) and the beta.4 gates (DMG smoke + FINAL-LAW publish). Both are one operator action away.

## Round 11 — 2026-10-18 00:53 PDT

- Retro's institutional fixes LANDED: packages/client/AGENTS.md new-plugin-package checklist items 7 (source aliases verified before build — the OOM postmortem) and 8 (controller zod declaration — the boot-break postmortem, with the grep guard). Commit 516fe4a.
- Operator gates re-polled this round: npm still beta.3, drafts still drafts — unchanged, waiting.
- Program has no remaining autonomous deliverables. Everything open is operator-owned: DMG smoke, FINAL-LAW publish, live-match verdict.
