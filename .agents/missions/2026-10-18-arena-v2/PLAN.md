# Arena v2 — all tiers, live

> **AMENDMENT 1 (2026-10-19, operator-directed full pass):** scope extended with the
> professional-grade review findings, executed red-test-first in slices:
> - **Lifecycle:** real cancellation (controllers stored per RoundChild; eliminate/stop abort them),
>   `stop` remote, round timeout (default 180s, clamp 30s–15min) with honest `stopReason`,
>   `failure?: string` on state for all-spawns-fail **and fold-refusal zombie** (advance() returning
>   a refusal must never strand an active match), `arena/wrong-phase` (not unknown-competitor) for
>   eliminate-on-done, nullable wire `match`, `crypto.randomUUID()` match ids.
> - **Security:** untrusted-content boundary — rival submissions framed as data inside `roundPrompt`,
>   record header stamps the plan as untrusted model output; brief length cap (32,000 chars) with
>   `arena/brief-too-long`; explicit Copy button replaces focus-triggered clipboard write;
>   parentAgentId authority documented at the wire type.
> - **Model (tier 1):** `startMatch(id, brief, personas?)` roster subset with persona validation;
>   `ArenaSubmission.stopReason?`; `matchStats()` per-competitor rounds/chars/stopReasons (chars
>   only — no usage seam exists, stated honestly); stats ride the state snapshot.
> - Gate fix: zod check becomes `! grep -q 'require("zod")' …` (grep -c exits 1 on the passing case).
> **AMENDMENT 2 (2026-10-19, build-system):** the full host bundle required (a) explicit-heap
> `build:lib:host` (tsc 6144 / tsdown 12288 — the whole-workspace typert program OOMed
> deterministically at 4–12 GB), (b) `unrun@0.3.1` dev-dep (tsdown 0.22.2 requires it for TS
> configs), (c) `generateInBatches()` in the typert generator + plugin wiring (bounded
> 8-package programs; same pattern as gen-cordis-catalog), (d) a loader-robust
> `REPOSITORY_ROOT` in `tsdown.client.ts` (unrun compiles configs into node_modules/.unrun/,
> breaking import.meta.url-derived roots), (e) `vendor/schemastery` project reference in
> arena-controller's tsconfig. Wire correction forced by the analyzer:
> `ArenaStateValue.match` is `ArenaMatch | null` (undefined is non-JSON at a Remote boundary).
> Deferred unchanged: token/cost totals (no SubagentResult usage seam), model-facing tool,
> multi-match, host persistence.

Objective: close the professional gaps (T1 lifecycle, T2 operator experience, T3 hardening) in the Arena, rebuild, deploy to the live GUI, verify served payload.

## Scope (build order)

Model `@xlaunch/arena`:
- `startMatch(id, brief, personas?)` — roster subset (default all five).
- `ArenaSubmission.stopReason?: string` — honest per-round outcome.
- `matchRecord` includes per-competitor stats (rounds, chars, non-completed stop reasons).

Controller `@xlaunch/api-arena-controller`:
- Keep run handles; `eliminate` disposes the killed child (real cancellation).
- New `stop` remote: dispose all children, clear match.
- Round timeout (default 180s, clamp 30s–15min): timed-out child submits `(timed out)` with stopReason, run disposed.
- `failure?: string` on state: surfaced when all spawns fail or fold refuses (no more silent death).
- `stats` tally on state: rounds, chars, stopReasons per competitor (seam exposes no token counts — chars only, labeled honestly).
- Spawn-fan-out respects roster subset.

Client `ui-workbench-arena`:
- Persona toggle chips on the start form (subset → start payload).
- Stop Match control while active.
- Failure banner (role=alert).
- Per-card stats line; judge-locked hint during angles/critique (labels the wait honestly).
- Explicit Copy record button.

Deferred (stated to operator, not hidden): token/cost totals need a `SubagentResult` usage seam (no fields exist today); model-facing tool registration and multi-match are follow-ups; persistence stays operator-paste (no host storage service exists to call).

## Gates

1. `pnpm run typecheck`
2. `pnpm run test:gui` (arena host + client specs extended)
3. `grep -c 'require("zod")' packages/api/remotes/lib/client.js` == 0 after regen
4. Bundle arena pkgs + remotes, rebuild web, `curl` combo client URL → contains `stop`.
5. Commit, journal, memory.
