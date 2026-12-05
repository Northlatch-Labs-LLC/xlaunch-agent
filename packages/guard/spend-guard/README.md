---
description: "Per-session token-budget guard that warns near a hard ceiling and stops the loop at it, for users and maintainers choosing, configuring, or debugging the guard."
kind: "package-reference"
---

# @xlaunch/spend-guard

## Summary

`xlaunch-spend-guard` puts a hard ceiling on what one session can spend in billable tokens — uncached input plus output, the tokens actually consumed at full price; cache reads and writes are excluded because they are priced an order of magnitude below input and their volume reflects provider counter behavior, not harness spend. As usage accumulates from provider-reported accounting, the model receives a one-time durable notice at the configured warn fraction (default 80%), and at the ceiling further loop steps are refused with a durable explanation the model can read — the same enforcement seam compaction uses, so a ceiling stops the loop instead of silently buying one more model call. Cumulative spend persists through `@xlaunch/durable`'s `BudgetLedger` journal, so a crash or restart cannot reset what was already paid for.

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

Mount it when a session must not run past a token bound — unattended runs, cost-capped deployments, eval harnesses. The `xlaunch` base bundle ships it with a deliberately generous ceiling (2,000,000 billable tokens): it is present and accounting by default, and it binds when an operator lowers the number.

### When to choose it

Choose it when runaway sessions are the failure you want bounded hard rather than merely visible. Pair it with the `/cost` command (`xlaunch-command-cost`) so a model — and you — can read the session's accounting on demand. Do not use it as a billing system: it bounds one session's provider-reported tokens, and it does not convert tokens to money (no price table exists in-repo by design; the evals budget gate carries operator-supplied prices where needed).

### Configuration

```yaml
- name: '@xlaunch/spend-guard'
  config:
    ceilingTokens: 2000000   # hard ceiling, billable tokens per session
    warnFraction: 0.8        # one-time durable notice at this fraction
    journalDir: /path/dir    # optional; persist ceilings across restarts
```

| Field | Default | Meaning |
|---|---|---|
| `ceilingTokens` | — (required) | Hard ceiling on billable tokens per session; reached, further model calls are refused |
| `warnFraction` | `0.8` | Fraction of the ceiling that triggers the one-time warning; must be strictly between 0 and 1 |
| `journalDir` | temp dir per session id | Directory for the crash-safe spend journal; set it to share a ceiling across restarts |

Invalid configuration fails at startup — a non-positive ceiling or a warn fraction outside (0, 1) — never a silently unguarded session.

### What you get

The model sees a durable notice once, at the warn fraction: what has been spent, of what ceiling, at what percent. At the ceiling, the next step is refused with a durable explanation — save your work, start a new session for a fresh budget — and the loop ends `blocked` instead of issuing another model call. Accounting is last-wins per step, so a retried attempt replaces its predecessor's sample instead of stacking on it.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

Accounting observes `assistant/message` usage deltas — a pure fold, no appends inside the event-dispatch boundary (reentrant appends are rejected there). Both notices append at the `agent/pre-step` boundary, the same site compaction uses, into the durable surface with `surfaceOp: 'append'`. Enforcement returns `{ kind: 'reject' }`, which the agent loop turns into a `blocked` turn end. The `BudgetLedger` journal (crash-safe, exactly-once admission) persists cumulative spend; `spent()` on a fresh plugin instance restores what the journal recorded.

The REAL-composition spec drives a real agent loop with a scripted adapter whose steps report fixed usage, asserting the warn-once notice, the exhaustion notice, the exact number of model calls bought before the ceiling, and that a fresh guard instance over the same journal enforces the persisted spend.

-----

<a id="further-exploration"></a>
## Further Exploration

- [token-meter](../../llm/token-meter/README.md) — the measurement service; the guard's billable definition matches its usage projection's uncached-input + output buckets.
- [durable](../../durable/) — the journal and `BudgetLedger` the ceilings persist through.
- [command-cost](../../llm/command-cost/README.md) — the `/cost` command that reads the same accounting.

-----

<a id="model-experience"></a>
## Model Experience

### Budget notice and ceiling refusal

#### What the model sees

A durable user-side notice at the warn fraction, and a refusal with its reason at the ceiling — both name the numbers so the model can act on them.

##### Budget notice as the model reads it

```markdown
Token budget notice: this session has consumed 45 billable tokens of its 40 ceiling (113%). Wrap up efficiently; at the ceiling further model calls are refused.
```

##### Ceiling refusal as the model reads it

```markdown
Token budget exhausted: this session reached its 40 billable-token ceiling, so further model calls are refused. Save your work and end the session; a new session starts with a fresh budget.
```

#### Token effect

Two short fixed-form lines per session at most. The guard adds no system-prompt text, no tool schema, and no per-request overhead.

#### KV Cache effect

Append-only; notices follow the reusable request prefix and do not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when the guard is a poor fit. They are current package constraints, not a task backlog.

- **Provider-reported usage only** — a provider that reports no usage contributes nothing; the guard cannot bound what no adapter reports.
- **Billable tokens, not dollars** — no price table; a spend bound in USD requires the evals-style operator price map, deferred until a consumer exists.
- **Per-session scope** — ceilings do not aggregate across sibling sessions or subagents; a fleet cap needs a coordinator-side ledger.
- **The last step may overshoot** — usage lands after a model call completes, so a step that crosses the ceiling has already been bought; the ceiling refuses the *next* call.

<a id="dev-note"></a>
### Dev Note

The warn threshold must be reachable at a step boundary: a warning whose threshold falls between two steps' cumulative spend never fires (the first integration test hit exactly this). The spec's budgets are chosen so the warn boundary is crossed exactly at a pre-step site.
