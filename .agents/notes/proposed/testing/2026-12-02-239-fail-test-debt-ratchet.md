# Testing Debt Paydown: The 239 Failing Tests

- **Class:** testing
- **Status:** proposed (created 2026-12-02)
- **Origin:** estate audit 2026-11-29 finding "agent's 239 test fails", reconfirmed in the
  2026-12-02 estate map; operator decision 2026-12-02: stop carrying this ambient — ticket
  it, schedule the review.

## Problem

`main-release` (bd24084, 2026-11-21) carries **239 failing tests** recorded in the
2026-11-29 estate pass. The failures are ambient: everyone knows they exist, nobody owns
them, and their count is folklore rather than a tracked number. Meanwhile this repo is the
harness the operator runs daily — red here is normalized, which hides *new* regressions
inside the known noise.

## Why this matters now

The 2026-12-02 estate audit's position statement: the bottleneck is convergence, not
capability. A product that needs "one fresh release before it can be sold" (asset card,
xlaunch-agent) cannot ship a credible release through a red suite. This debt is the single
largest known blocker to the xlaunch-agent revenue path.

## Proposal

Do **not** fix tests ad hoc. Convert the noise into a tracked, shrinking number:

1. **Baseline (first session, ≤2 h):** run the full suite once; capture the exact failing
   set (name + file + reason) into this note as a checklist. Freeze the count at N on the
   day of the baseline.
2. **Ratchet:** from then on, no change may increase the failing count. Every fix that
   decreases it updates the checklist. The number only moves down.
3. **Triage into three buckets** during the baseline run:
   - *stale assertion* — test asserts old behavior that intentionally changed → update test
   - *real bug* — production code is wrong → bug-fix note + fix
   - *zombie* — tests a feature that no longer exists → delete test
4. **Cadence:** one 2-hour paydown session per week. First session: **Monday 2026-12-07,
   09:00** (calendared 2026-12-02). Stop conditions: suite green, or two consecutive
   sessions with zero failures fixed (then re-triage — the model above is wrong, not the tests).

## Supersession check (2026-12-02)

Searched the active tree for older notes covering a failing-test paydown policy: none found.
Existing testing notes are mechanisms (CI gates, perf budgets, snapshot corpora); nearest
neighbors are archived flaky/coverage budget notes, which cap flakiness in CI but do not
own a baseline-and-ratchet policy for known failing tests. No full or partial supersession;
nothing to archive under `xlaunch-archive-agent-notes`.

## What we give up

- No "fix a few tests while passing through" — that's the ambient mode that produced 239.
- No skipping the ratchet under release pressure; a release that adds failures fails the gate.

## Success measure

Failing count goes 239 (2026-11-29 baseline) → published, then strictly decreases weekly;
suite green before the next xlaunch-agent release cut.
