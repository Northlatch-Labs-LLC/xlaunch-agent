# Arena v2 professional pass — delivery status (2026-10-19, round 1)

> **RESOLVED (round 2, operator chose A).** The blocked host bundle is green. Final chain:
> (1) the OOM was never the loader — it was the typert workspace sweep building ONE
> whole-repo compiler program (267 packages); deterministic OOM at 4–12 GB disproved any
> fixed-heap fix. (2) Fix: `generateInBatches()` on `WorkspaceTypertGenerator` — bounded
> 8-package programs, the exact pattern `gen-cordis-catalog` already uses — wired into the
> plugin's `emitWorkspace`. (3) The batched pass immediately caught a real wire violation:
> `ArenaStateValue.match: ArenaMatch | undefined` is non-JSON at a Remote boundary → changed
> to `| null` (backend, client, specs aligned). (4) The corner-shape gate caught `.chip`
> missing `corner-shape: round` — fixed. Final gates, all captured: **build:lib:host exit 0**
> (typert artifacts regenerated Oct 19 08:37; `method: 'stop'` at line 247, `arena/brief-too-long`
> at index.d.ts:44, and the nullable `match` union verified in regenerated artifacts),
> **full repo typecheck exit 0 / 0 errors**, **zod gate PASS** (fixed `! grep -q` form),
> **Arena suites 40/40 + corner-shape 4/4**, **test:gui 4,279 passed / 11 failed — both
> remaining files proven pre-existing at HEAD** (spill-policy-terminal: 10 failed at HEAD in
> isolation; win32-dialog: Windows-only surface on macOS). Repo changes beyond Arena:
> `package.json` explicit-heap build passes (tsc 6144, tsdown 12288, `node
> ./node_modules/tsdown/dist/run.mjs`), `unrun@0.3.1` dev-dep (tsdown 0.22.2 requires it for
> TS configs), typert generator batched emission, `REPOSITORY_ROOT` loader-robust derivation
> in `tsdown.client.ts`, `arena-controller` tsconfig `vendor/schemastery` reference.

## Delivered (verified green)

**Model `@xlaunch/arena` — 14/14 tests pass** (`vitest run packages/subagent/arena`, 1 file, 14 passed):
- `startMatch(id, brief, personas?)` roster subset, canonical order, unknown-persona and empty-subset refusals
- `ArenaSubmission.stopReason?` honest per-round outcome
- `matchStats()` per-competitor rounds/chars/stopReasons (chars — no token seam, stated in JSDoc)
- `matchRecord()` stamps **Untrusted model output** header
- `advance()` refuses a round with zero live competitors (was: fold-march to an unjudgeable final)

**Controller `@xlaunch/api-arena-controller` — 15/15 tests pass** (5 pre-existing + 10 new):
- `stop` remote: disposes every in-flight child, clears match, records operator-stop
- Real cancellation: eliminate() disposes the eliminated child's run mid-round (`AbortController` stored per `RoundChild`)
- Round timeout (config `roundTimeoutMs` via schemastery `static Config`, default 180s, clamp 30s–15min): abort **and dispose** (the seam's contract), submission carries honest `timed out`/provider reason
- `failure?: string` on `ArenaStateValue` for all-spawns-fail, fold-refusal (names elimination cause), and last-competitor-eliminated (fails in the eliminate() operation itself)
- Brief cap 32,000 chars → `arena/brief-too-long`; nullable wire `match`; `crypto.randomUUID()` ids
- Untrusted-content boundary: `UNTRUSTED_FRAME` in critique/final prompts
- Judged record returns `stats`; `RemoteError` typed vocabulary verified (`code` assertions)
- Test-fidelity upgrades: hanging-run fake resolves `aborted` on dispose (real driver contract, `subagent-in-process-driver/src/index.ts:229`)

**Client `ui-workbench-arena` — 11/11 tests pass** (jsdom specs, behavior-level):
- Persona chips (subset start payload; all-5 sends no field; last chip undeletable)
- Stop button, `role=alert` failure banner, per-card stats line, judge-locked hint
- Explicit Copy record button (copy on click; focus never copies — S3 closed); `{param}` locale substitution; zh+en dictionaries
- Pre-existing spec bugs fixed and verified at HEAD before fixing: `sessionId={undefined}` vs `'current'` expectation (2 tests red at fda5eb8), `t()` stub lacking `{param}` substitution

**Typecheck**: `tsc -b` green (exit 0) for `packages/subagent/arena` and `packages/api/arena-controller` full graphs.

**Docs in-commit**: all three READMEs (Model Experience, content boundary, lifecycle contract, limitations incl. chars-not-tokens and parentAgentId authority); `tsconfig.json` gained the `vendor/schemastery` project reference (sibling-controller convention); **`packages/client/tsdown.client.ts` REPOSITORY_ROOT robustness fix** (loader-independent root derivation).

**Plan**: `PLAN.md` AMENDMENT 1 records the extended scope and the gate-3 grep fix.

## Blocked (operator decision needed) — full host bundle / typert regen

`pnpm run build:lib:host` cannot complete on this box, **reproducible at HEAD without any of my changes** (verified by stash-bisect: HEAD + unrun installed → OOM; HEAD with lockfile resolution → `Failed to import module "unrun"`).

Root cause chain, with evidence:
1. tsdown 0.22.2's registry metadata now declares `unrun` as an optional peer; the repo lockfile predates it, so yesterday's build ran with the tsx fallback loader. Any fresh `pnpm install` re-resolution (triggered by my legitimate `@xlaunch/schemastery` dependency addition) pulls unrun in.
2. unrun compiles every `tsdown.config.ts` into `node_modules/.unrun/`, so `tsdown.client.ts`'s `import.meta.url`-derived root pointed into `node_modules/` → workspace-manifest glob found 0 manifests (reproduced in isolation). **Fixed** by my REPOSITORY_ROOT walker — the manifest error is gone with unrun present.
3. Remaining failure under unrun: OOM (`Abort trap 6`) in the typert analysis pass at the script's 4096 MB heap, and again at 6–8 GB in direct invocations. Not bisected to a package — the crash lands after `[@xlaunch/tool-ralph]` during the workspace sweep.

Blocked outputs: regenerated `typert.remote-client.*` (carries the new `stop` remote + nullable match for the client face — the client package's tsc shows exactly one error, `Property 'stop' does not exist on type 'TypertRemoteNamespace$6172656e61'`, from the stale artifact), full-repo typecheck, `test:gui`, zod regen check, web bundle.

Suggested operator paths (any one unblocks):
- **A (recommended):** accept the lockfile delta + unrun pin, keep the tsdown.client.ts root fix, and raise the script heap (`--max-old-space-size` 4096→8192 in root package.json) or split the workspace sweep; then run the regen.
- **B:** pin `tsdown` to a version whose optional-peer set predates unrun (lockfile-only change), restoring yesterday's loader path exactly.
- **C:** run the bundle on the CI host, which may carry a different heap/toolchain.

## Notes for the next session
- 2 uncommitted bisect artifacts: none — working tree holds only mission changes (25 paths) + plan/memory.
- `verify-client-ui-i18n`: 3 pre-existing violations in `ui-conversation`/`ui-start` (not Arena; untouched per repo rule).
- Node engine warning (repo wants ≥22.19, box has 22.13.1) — cosmetic but worth aligning.
