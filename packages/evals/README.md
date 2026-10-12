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

None.
