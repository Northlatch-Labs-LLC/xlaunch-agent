---
description: "Task-dir eval harness: declarative checks, deterministic mock and live SDK drivers, canary verification, scorecards, and the regression alarm."
kind: "package-reference"
---

# @xlaunch/evals

## Summary

`@xlaunch/evals` scores xlaunch agent sessions against data-authored tasks. One task directory (`tasks/batch-<N>/<task-id>/`) holds a `manifest.json` (prompt, category, declarative checks, step budget), a `fixtures/` workspace, and two mock scripts: `mock-success.json` genuinely accomplishes the task and `mock-failure.json` is the near-miss a real model might produce. The `xlaunch-evals` CLI materializes the fixtures into a fresh temp workspace per run, drives the task through a `mock` driver (deterministic script replay — no network, no model, no clock) or a `live` driver (one real headless session through `@xlaunch/sdk-client`), evaluates the checks, and writes a scorecard plus per-task results JSONL. `canary` proves every task's verifier both ways before the task is trusted; `alarm` refuses scorecard regressions; `report` renders a card for humans.

## Table of Contents

- [Use this package](#use-this-package)
- [Task format](#task-format)
- [Add a task](#add-a-task)
- [Driver modes](#driver-modes)
- [The evidence catalog](#the-evidence-catalog)
- [Alarm semantics](#alarm-semantics)
- [CI contract](#ci-contract)
- [Adapters: pluggable task sources](#adapters-pluggable-task-sources)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The commands run from source through the root scripts; `--tasks-root` defaults to this package's `tasks/` tree.

```sh
pnpm run evals:canary                 # verify every task's checks discriminate (exit 0 required)
pnpm run evals:canary -- --id golden-sample        # probe one task while siblings are half-written
pnpm run evals:run                    # score the whole suite, mock mode (hermetic)
pnpm run evals:run -- --mode mock --mock-script failure --out degraded.json  # score the near-miss scripts: most tasks fail their checks, execution still exits 0
pnpm run evals:run -- --mode live --out live.json  # score through real sessions (needs credentials)
pnpm run evals:alarm -- --baseline base.json --current now.json   # exit 1 on regression
pnpm run evals:report -- scorecard.json
```

`run` writes the scorecard named by `--out` (default `evals-scorecard.json`) plus a per-task results JSONL next to it (`evals-scorecard.results.jsonl`, one `{id, category, executed, passed, error?}` per line). Exit codes reflect execution, never the pass rate: 0 when every task executed to completion (failed checks included — the scorecard owns those and `alarm` judges them), 1 when a task's driver failed to complete, 2 usage or load error. The pass-rate signals live elsewhere: a non-discriminating verifier fails `canary`, and a pass-rate drop fails `alarm`. A selection that matches zero tasks is a usage error, never a silent pass.

<a id="task-format"></a>
## Task format

```
tasks/batch-<N>/<task-id>/
  manifest.json        # id, batch, category, title, prompt, fixturesDir, checks, constraints.maxSteps, notes?
  fixtures/            # initial workspace files, copied to a temp dir per run
  mock-success.json    # scripted action list that genuinely accomplishes the task
  mock-failure.json    # the near-miss a real model might produce; MUST fail at least one check
```

`checks` is declarative only, from this exact vocabulary, and must be deterministic on the fixture workspace alone — no arbitrary shell, no network, no clock:

| Check | Meaning |
|---|---|
| `{type:"file_exists", path}` | the workspace holds the file |
| `{type:"file_absent", path}` | the workspace does not hold the file |
| `{type:"file_contains", path, text}` | the file contains the exact substring |
| `{type:"command_exit", argv}` | the command exits 0, run inside the workspace without a shell |

`command_exit` argv heads are limited to `node` and `git`; `node` resolves to the running Node for hermeticity. Git argv may not define command aliases or carry `!`-prefixed values (git runs those through a shell, so they would smuggle arbitrary execution behind the whitelisted head); the `node` scripts are trusted author data and run with node's own powers — the whitelist bounds the interpreters, not what they can do. Paths are workspace-relative and may not escape the workspace; violations reject at load (see `src/schema.ts`). Mock scripts replay three action types — `write_file`, `delete_file`, and the same `node`/`git`-limited `command` — one action per step, bounded by `constraints.maxSteps`.

A fixtures directory that needs a pre-seeded git repo ships the repo as `.git-seed/` — its `.git` under a neutral name. Workspace materialization renames it to `.git` before the driver runs, so mock actions and `git` checks see a working repo. The indirection exists because git cannot track a literal `.git` directory inside another repository (staging records a gitlink and the content is lost), so the seed could never be committed under its runtime name.

`category` names one of the ten evidence-catalog categories: `file-edit`, `shell-command`, `git-operation`, `test-authoring`, `refactoring`, `debugging`, `code-review`, `documentation`, `search-navigation`, `multi-file-scaffold`.

<a id="add-a-task"></a>
## Add a task

1. Create `tasks/batch-<N>/<task-id>/manifest.json` with a realistic `prompt`, a `fixtures/` directory, and checks that a correct solution passes deterministically.
2. Write `mock-success.json`: the minimal scripted actions that genuinely accomplish the task.
3. Write `mock-failure.json`: a plausible near-miss (wrong string, leftover backup, missed step) that fails at least one check.
4. Prove it: `pnpm run evals:canary -- --id <task-id>` must exit 0 — success must pass every check and the failure must fail one. A task that cannot discriminate is rejected by the suite, not by review alone.

Selection flags load only the selected tasks; an unusable sibling directory is a warning on stderr, never a crash, so auditors and CI can probe one task while siblings are still being written.

<a id="driver-modes"></a>
## Driver modes

- **`mock`** (`src/driver-mock.ts`) replays a task's scripted action list deterministically and exists so CI is hermetic and so the verifier is proven both ways. `run --mode mock` replays the success script: the scorecard reflects whether the suite's own expectations hold today. `--mock-script failure` replays the near-miss scripts instead — execution and check outcomes are separate axes, so a degraded run where most tasks fail their checks still executes cleanly and exits 0, leaving the pass-rate drop for `alarm` to judge against a baseline.
- **`live`** (`src/driver-live.ts`) drives one real headless session via `@xlaunch/sdk-client`'s `Xlaunch` run API: the runtime subprocess boots the `sdk` profile (the SDK client's documented default) with the task workspace as session cwd, the model is pinned through the SDK initialize handshake from the evidence catalog, and steps are counted from the session's `step/start` events against `constraints.maxSteps`. A turn that ends for any reason other than `completed` — a failed model call, a cancellation, blocked tools — fails the driver (`ok: false`), so an infrastructure failure is reported as such and never as a check failure against a pristine workspace. One bounded exception: a turn the gateway capacity-refused with a declared retry window (`has no capacity until <time>`) is retried on a fresh session up to two times, honoring the named window up to two minutes; longer windows and every other non-`completed` turn fail the run loud. Credentials are never handled by the driver: the child harness resolves them exactly as every harness launch does (the gateway route's `apiKeyEnv` reference through the `credentials-local` provider — `XLAUNCH_API_KEY` in the environment wins, then the credential store, then `.env`), so the driver only chooses which environment the child inherits. `XLAUNCH_GATEWAY_URL` may repoint the route (for example at `pnpm run mock:llm`); a fresh temp `XLAUNCH_HOME` per run keeps profile initialization hermetic. Before the child boots, the driver seeds that home with byte copies of the default home's credential files (`.credentials.yaml`, `.env`, owner-only) so a key resolves through the same store and `.env` layers as every harness launch — the module never reads key material itself. The driver still preflights the resolution before any child spawns: when nothing resolves anywhere (`XLAUNCH_GATEWAY_URL` unset, `XLAUNCH_API_KEY` blank, and no default-home credential files), the run fails immediately with that guidance instead of a mid-turn remote `401 Invalid API key` sent to the production gateway without an `authorization` header.

<a id="the-evidence-catalog"></a>
## The evidence catalog

`src/catalog.ts` owns the category vocabulary and maps every category to the model the live driver pins plus an evidence note recording why. Every category routes to `auto`, the shipped `sdk` profile's baseline gateway route id, because the notes must name evidence, not aspiration: the baseline route keeps per-category failures attributable to the agent loop until a named-model rollout measures a real delta. Change one entry at a time, note included; `routeFor` refuses any category the catalog does not declare.

<a id="alarm-semantics"></a>
## Alarm semantics

`alarm --baseline B --current C` compares same-mode scorecards only. It exits 1 when the overall pass rate or any shared category regresses beyond a small epsilon (1e-9; float noise counts as equal), when a baseline category stops running, or when the suite shrinks — a dropped task never ran, so a smaller suite is never a passing one. It exits 0 when equal or better, and exits 0 with an informational note when the modes differ — mock and live numbers are never compared. Categories that are new in the current card are noted; they have no baseline to protect.

<a id="ci-contract"></a>
## CI contract

The hermetic gate is `pnpm run evals:canary` (every committed task discriminates both ways) plus `pnpm run evals:run` in mock mode (the suite passes and the scorecard is current). Both need no credentials, no network, and no model. The nightly workflow (`.github/workflows/evals-nightly.yml`) owns the full suites: the hermetic lane runs the canary, the mock run, and the alarm against `baselines/mock-baseline.json` every night; the live lane runs only when the `ANTHROPIC_API_KEY` repository secret exists, mounts the secret as the `XLAUNCH_API_KEY` credential override for `--mode live`, and alarms against `baselines/live-baseline.json` once one is committed. PR CI stays cheap: a pull request that touches `packages/evals` proves the verifiers with the canary and never runs full suites. Baselines are refreshed by hand — CI never pushes: run live locally (`pnpm run evals:run -- --mode live --out scores/live-nightly.json`; it spends model quota), review with `pnpm run evals:report -- scores/live-nightly.json`, then commit the scorecard as `packages/evals/baselines/live-baseline.json` so later nightlies alarm against it.

<a id="adapters-pluggable-task-sources"></a>
## Adapters: pluggable task sources

The task directory is this package's pluggable source format: `src/loader.ts` is the only component that knows how tasks are discovered, and everything downstream consumes `LoadedTask`. A future external benchmark adapter implements the same interface against its dataset and lands in `packages/evals/` beside this package — the mapping plan:

- **SWE-bench-Verified**: one adapter package maps a dataset instance to a `LoadedTask` — repo checkout at the base commit replaces `fixtures/` materialization, the issue text becomes `prompt`, the FAIL_TO_PASS/PASS_TO_PASS tests become `command_exit` checks (`argv[0]:"node"` per this package's whitelist is too narrow for pytest, so the adapter route adds its own runner whitelist), and there is no mock pair until someone authors one, so those tasks surface only in `run`, not `canary`.
- **terminal-bench**: the adapter maps a terminal task's Dockerfile-plus-tests shape to fixtures (an init script the workspace materializer applies), the task description to `prompt`, and the test suite to `command_exit` checks; the live driver's `sdk` profile already mounts the persistent shell the tasks assume.

No dataset is downloaded by this package; adapters own their data plumbing and licensing.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

| File | Role |
|---|---|
| [`src/types.ts`](src/types.ts) | The vocabulary: checks, actions, manifests, driver outcomes, scorecards |
| [`src/schema.ts`](src/schema.ts) | Schemastery schemas plus the whitelist assertions (workspace-local paths, `node`/`git` heads, integral budgets) |
| [`src/catalog.ts`](src/catalog.ts) | The ten categories and each one's live model + evidence note |
| [`src/loader.ts`](src/loader.ts) | Task discovery, selection flags, warn-and-skip loading |
| [`src/workspace.ts`](src/workspace.ts) | Fresh fixture workspace per run, always cleaned up; restores a shipped `.git-seed` to `.git` |
| [`src/checks.ts`](src/checks.ts) | The four declarative checks, deterministic on the workspace alone |
| [`src/driver-mock.ts`](src/driver-mock.ts) | Deterministic scripted replay |
| [`src/driver-live.ts`](src/driver-live.ts) | One real session per task over the SDK run API |
| [`src/runner.ts`](src/runner.ts) | runTask and the two-way canaryTask |
| [`src/scorer.ts`](src/scorer.ts), [`src/alarm.ts`](src/alarm.ts), [`src/report.ts`](src/report.ts) | Aggregation, regression comparison, rendering |
| [`src/cli.ts`](src/cli.ts), [`src/bin.ts`](src/bin.ts) | Commands, exit codes, process entry |

</details>

-----

<a id="model-experience"></a>
## Model Experience

### The live task prompt

#### What the model sees

In live mode the task manifest's `prompt` is the session's user prompt, sent through the SDK runtime with the `sdk` profile's system prompt and tools; the checks, notes, and mock scripts never reach the model. The text is per-task and authored in each `manifest.json`.

#### Token effect

One task prompt plus the profile's fixed system prompt per live run; the mock driver sends no model request at all.

#### KV Cache effect

Each live run opens a fresh session, so there is no cross-run prefix reuse; within one run the profile's append-only conversation grows the cache normally.

## Known Limitations and Deferred Work

- **Live runs need real credentials and are never hermetic** — the mock driver and the canary carry the hermetic guarantee; the live driver runs in the nightly only when the `ANTHROPIC_API_KEY` repository secret exists and stays operator-driven otherwise (optionally against `pnpm run mock:llm` via `XLAUNCH_GATEWAY_URL`).
- **No in-tree external-benchmark adapters yet** — the task-dir format and `LoadedTask` are the adapter seam (see [Adapters](#adapters-pluggable-task-sources)); SWE-bench-Verified and terminal-bench mappings are documented but not built, and this package downloads no datasets.
- **The check vocabulary is deliberately small** — `command_exit` runs only `node` and `git` heads; richer verification (pytest, language toolchains) waits for the adapter route's runner-whitelist extension rather than widening this package's hermetic bar.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

This Dev Note is working context for maintainers and is explicitly non-authoritative; shipped behavior lives in the sections above and the package code.

- **`baselines/` is a data directory, not a package** — the committed scorecards live one level up in `packages/evals/baselines/` (the nightly workflow's alarm path) with no `package.json`, so the host build sweep (`tsdown.config.ts` `workspace`) explicitly excludes that path; without the exclusion tsdown sweeps the directory in, names it after the repo-root manifest, and fails on the missing `lib/types` entry.
- **`live-baseline.json` is absent by design until the first live night** — the nightly workflow gates the live alarm on `hashFiles` and posts a baseline-promotion note instead, because CI never pushes; an operator commits the first live scorecard by hand.

</details>
