# Retro — desktop-shell-beta4 + arena-v1 program

**Date:** 2026-10-18 · **Missions:** `.agents/missions/2026-10-17-desktop-shell-beta4`, `2026-10-17-arena-v1`

## Planned vs actual

| Plan step | Planned | Actual | Variance |
|---|---|---|---|
| Shell hardening (1) | 1 step, ~90 min | 1 round, gates first pass | on time |
| Window memory (2) | 1 step | folded into step 1 | −1 dispatch |
| Traffic-light verify (3) | pixel-verify in booted app | **deferred into DMG smoke** (operator gate) | honest deferral |
| Coverage decision (4) | spec-or-document | documented (Electron mock = hand-built suite, declined per policy) | as planned |
| Version train (5) | 1 step | 1 round + 2 machine landmines (pnpm shim, npm-cache EACCES) | +40 min |
| Artifacts (6) | pack + DMG + drafts | done first pass after landmines | on time |
| Operator gates (7) | smoke + publish | **still open (operator)** | waiting |
| Ship prompt (8) | after GO | delivered early (round 10) | pulled forward |
| Arena plan+host (1–3) | 3 steps | 2 rounds; specs caught 3 real bugs (publication, persona id, final-round chaining) | the spec discipline paid |
| Arena client (4–5) | 2 steps | 2 rounds + corner-shape gate catch | +1 real fix |
| Arena bundle (6) | bundle + e2e | **5 rounds lost to the OOM stack** | the big variance |
| Arena live (7) | live match | HTTP-verified live; operator verdict pending | awaiting operator |

## What went wrong, institutionally

1. **The tsconfig.base.json alias rule is undocumented for new packages.** `verify-tsconfig-paths` exists but nothing in the new-package checklists says "run it before building." Cost: the OOM masqueraded as a memory problem for 5 rounds. **Fix forward:** the checklist (packages/client/AGENTS.md §new-plugin-package-checklist) should list it; recorded in memory `arena-v1-delivery` meanwhile.
2. **The controller-zod convention is invisible.** files-controller declares it; nothing tells a new controller author. Same fix path.
3. **My instinct on the OOM was wrong twice** (exports-map theory; tsconfig-shape theory) while the subagent's fresh-context systematic diff found it in one pass. **Lesson:** dispatch the diff-against-working-precedent subagent EARLIER for "build infrastructure behaves impossibly" class failures.

## What went right

- Spec-first discipline: every one of the 8 real Arena bugs was caught by a spec or a repo gate, never by luck.
- Bisect discipline on the boot break (3fd9c61 anchor both directions) turned a mystical failure into a one-line zod declaration.
- The operator gates were never blurred: no publish, no draft, no tag moved without the operator.
- Machine landmines got fixed at the machine level (pnpm binary, sandbox escalation) and documented, not worked around repeatedly.

## Numbers

- 12 commits on main-release (3 feature, 1 bump, 4 arena, 4 docs).
- 4,285 tests in the GUI lane; 4,283 passing at close (1 pre-existing, 1 skip).
- 18 arena specs + 3 e2e, all green. Build: 230 client artifacts.
- Operator time consumed so far: ~25 min (two decisions + one npm login). Everything else autonomous across 10 rounds.
