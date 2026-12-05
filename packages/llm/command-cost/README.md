---
description: "The /cost chat command: this session's cumulative token and cache accounting from the shared token-meter projections, for users reading what a session spends."
kind: "package-reference"
---

# @xlaunch/command-cost

## Summary

`xlaunch-command-cost` adds a `/cost` command to chat UIs: type it and the session answers with its cumulative token accounting — uncached input, output, the billable sum, and cache reads/writes — read straight from the `tokenUsage` projection, the same fold the occupancy UI and compaction decisions consume. It costs no model call, adds no measurement code, and never enters the durable log beyond the command lifecycle records every command carries.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Type `/cost` in a chat UI to see the session's accounting. The `xlaunch` base bundle mounts it beside the token-meter it reads, so it is usually already available.

### What you get

```
Session token accounting (provider-reported):
- input (uncached): 180
- output: 80
- billable (input + output): 260
- cache reads: 400 (priced far below input; free context reuse)
- cache writes: 25
```

Billable is the number to watch: cache reads cost an order of magnitude less than input, so uncached input plus output is what the session actually consumes at full price.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

The handler reads one `sessionProjections.snapshot(session, ['tokenUsage'])` cut and renders it. The projection folds provider-reported usage with the same last-wins-per-step rule everywhere else applies, so retried attempts never double-count. The command is a pure read: no model call, no writes.

-----

<a id="further-exploration"></a>
## Further Exploration

- [token-meter](../token-meter/README.md) — the projection the command renders.
- [spend-guard](../../guard/spend-guard/README.md) — the ceiling guard; its billable definition matches this report.

-----

<a id="model-experience"></a>
## Model Experience

### /cost result

#### What the model sees

The rendered accounting block above, as the command's success text — plain lines, stable labels, exact integers.

##### The accounting block

```markdown
Session cost: input 12,340 tok · output 3,210 tok · cached 9,800 tok
```

#### Token effect

One short report per invocation; zero standing cost when unused.

#### KV Cache effect

Append-only; the result follows the reusable request prefix and does not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when the command is a poor fit. They are current package constraints, not a task backlog.

- **No USD figures** — tokens only; a price map is an operator concern and exists only in the evals budget gate today.
- **Projection-gated** — without the token-meter mounted, the command reports all zeros rather than failing; a composition without accounting has nothing to report.

<a id="dev-note"></a>
### Dev Note

The spec seeds real `assistant/message` events through the real token-meter fold and pins the rendered lines verbatim — the report text is a model-visible contract.
