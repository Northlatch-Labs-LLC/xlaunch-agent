# Mission: mission-control-v2

**Objective:** Ship the pitched maximalist stack as measured reality: self-auditing OS, routed
workforce, evidence ledger, and a demonstrated GUI-verified delivery — best-in-class by proof, not
by assertion.
**Operator:** Northlatch Labs operator · **Value:** delegation leverage with an audit trail.
**Success criteria:**
1. `eval_check.py`: 0 fail, 0 warn (WARNs dispositioned in writing, not silenced).
2. Ledger audit passes: every "done" claim in delivery docs maps to captured output.
3. One end-to-end GUI-verified delivery with replayable evidence.
**Budget:** 9 steps · ~4 h wall · ≤ $40 — hard stop at 2x overage; 90% alert pauses non-critical.
**Out of scope:** deploy/publish/spend (operator gates), engine enforcement of prune-14d (repo F1).

## Steps

| # | Step | Owner | Dep | Deliverable contract | Gate | Risk / rollback |
|---|------|-------|-----|----------------------|------|-----------------|
| 1 | Disposition the 2 WARNs (review-tier doctrine test case) | me | — | Written ruling each: keep/suppress, with rationale in journal | eval_check re-run: warn count matches ruling | Review tier creeps strict → operator-gated; rollback = revert word |
| 2 | Fan-out workers write ledger rows; I merge (one writer/file) | me | 1 | `ledger.jsonl` + merge protocol | Worker rows schema-valid; zero cross-edits (git diff) | Worker overlap → re-dispatch once w/ failure in contract |
| 3 | Tiered-routing doc priced by cost-of-being-wrong | architect | 1 | routing.md, 3 tiers w/ $/dispatch | Doc matches 5 dispatches' actuals ±30% | Misprice → re-measure, not re-argue |
| 4 | Baseline retro: planned-vs-actual variance table | me | 1 | retro.md | Every variance row names a cause | N/A (read-only) |
| 4a | Skills self-audit corpus: corpus self-test PASS | worker | 2 | corpus test output captured | Guard corpus test green | Strict-tier FP → WARN + context per §10.1 |
| 5 | GUI-verified delivery: launch, drive, verify, screenshot | me | 2 | Evidence: state read + captured PNG | Verify-state predicate satisfied + PNG on disk | Focus/TCC drift → foreground fallback; kill by pid |
| 6 | Scrub gate on all artifacts | worker | 5 | scrubbed artifacts + coverage note | `scrub_secrets.py` clean exit | False scrub → restore from git-staged copy |
| 7 | Delivery package: outcome/runbook/rollback/metrics | me | 3,4,5,6 | delivery.md | Ledger audit: every claim ↔ output | Gap → open gate, never backfill prose |
| 8 | Retro + memory write-back | me | 7 | retro + memory entry | Memory read-back matches artifact | N/A |

## Risks & rollbacks (mission-level)
- **Scope fixed, approvals off:** any step needing escalation is *declined and reported*, not retried
  — session limit, not doctrine failure.
- **Rollback of record:** journal is append-only; code rollbacks via `git checkout` in worktree;
  quarantine (never delete) for unknown skills.
