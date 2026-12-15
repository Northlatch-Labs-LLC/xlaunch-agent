---
description: "The evals group map: the task-dir eval harness that scores agent runs with declarative checks and proves its verifier both ways."
kind: "package-group"
---

# packages/evals

## Summary

The evals group owns `@xlaunch/evals`, the repository's eval harness: eval tasks live as data under a task-dir format, the `xlaunch-evals` CLI drives each task through a mock or live agent session, scores the final workspace with a declarative check vocabulary, and compares scorecards for regressions. The harness is hermetic by default — CI runs the mock driver with no network, no model, and no clock — and the same task tree runs unchanged against a real session.

## Table of Contents

- [Packages](#packages)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

| Package | Role |
|---|---|
| [`evals`](evals/README.md) | The task-dir eval harness: manifests, declarative checks, mock/live drivers, `canary`/`run`/`alarm`/`report` CLI, and scorecards |

-----

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

CI contract, nightly: `.github/workflows/evals-nightly.yml` runs the harness every night. The hermetic lane always runs — `evals:canary`, `evals:run --mode mock` writing `scores/mock-nightly.json`, the scorecard (plus its results JSONL) uploaded as the `mock-nightly-scorecard` artifact, then `evals:alarm` against `packages/evals/baselines/mock-baseline.json`, which fails the job on any regression. The live lane runs only when the `XLAUNCH_API_KEY` repository secret exists: `evals:run --mode live --out scores/live-nightly.json` (the secret mounted as the harness's `XLAUNCH_API_KEY` credential override), `live-nightly-scorecard` artifact upload, then `evals:alarm` against `baselines/live-baseline.json` (under `packages/evals/`) when one is committed.

Live baseline refresh (CI never pushes): the first successful live night has no committed baseline, so the live job writes a baseline-promotion note to its job summary; an operator then runs live locally (`pnpm run evals:run -- --mode live --out scores/live-nightly.json`), reviews with `pnpm run evals:report -- scores/live-nightly.json`, commits the scorecard as `baselines/live-baseline.json` under `packages/evals/`, and opens a follow-up PR. Every later night alarms against it.

PR gate: a pull request touching `packages/evals` runs `evals:canary` only — every committed task's verifier must discriminate both ways; full mock/live suites and the alarm stay on the nightly.

</details>
