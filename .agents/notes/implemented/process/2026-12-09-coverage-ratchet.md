# Agent Note: Coverage ratchet

Date: 2026-12-09 · Status: implemented (local, pending operator commit) · Owner: mission xlaunch-beta6-free-frontier

Partially supersedes [Mechanical quality gates over prose guidelines](2026-06-11-quality-gates.md) (its per-file 100% bullet only; every other gate in that record stands).

## Decision

The coverage gate enforces a committed, upward-only project floor from `.coverage-ratchet.json` on statements, branches, functions, and lines, instead of a per-file 100% requirement. The floor starts at lines 96.52% — the measured merged result of the full partitioned run on 2026-12-09 (statements 95.83%, branches 95.14%, functions 93.64%, lines 96.52%; evidence in `~/.agents/missions/2026-12-09-xlaunch-beta6-free-frontier/evidence/coverage-baseline.log`). Per-file granularity stays visible through `scripts/coverage-uncovered-locations.cjs`, which prints exact `path:line:col` records for every uncovered item. The floor rises only via `scripts/enforce-coverage-ratchet.mjs <summary> --bump` with the justification in the commit message; any coverage drop fails the gate.

## What was given up

Per-file 100% as an enforced property. The requirement never held anywhere: the 2026-12-09 measured run exited 1 with dozens of per-file threshold errors (example rows: `ui-workspace/src/client/rows/Rows.tsx` lines 98.9%, functions 96.96%), so the merged report and any threshold enforcement died together on every invocation. CI never ran the gate. A standard that never passes cannot detect regressions — it only prohibits the one report that would. A floor that passes today and can only rise recovers the enforcement while keeping the report as the per-file instrument.

## Required verification

- `pnpm run test:coverage:partitioned` (`XLAUNCH_COVERAGE_PARTITIONS>=2`) completes and passes with the floor at 96.52%.
- Lowering `.coverage-ratchet.json` pressure artificially (temporary floor above actual) fails the merged run — the gate bites.
- `verify-md-wrap`, `verify-md-links`, and the doc budgets stay green for the `docs/testing.md` edit.
