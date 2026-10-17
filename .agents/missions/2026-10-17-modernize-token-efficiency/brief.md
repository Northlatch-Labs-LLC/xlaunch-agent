# Mission: modernize-xlaunch-token-efficiency

**Created:** 2026-10-17
**Operator directive:** "modernize Xlaunch, make it super token efficient… Xlaunch as the
most advanced agentic harness is a must… research the market and come up with the most
proficient and modern methods."

## Objective

Make Xlaunch the most token-efficient advanced agentic harness available: every model
request carries the minimum tokens the task needs, every cached token stays cached, every
expensive step runs on the cheapest model that can do it well, and the harness proves the
savings with measured numbers rather than claims.

## Why this is the main mission

Every session's cost is (tokens sent) × (price per token). Model price is external; tokens
sent are the harness's choice. A harness that wastes 40% of its context pays 40% more on
every single request forever, across every user and session — a bigger lever than any
single feature. The engineering discipline already exists (README Model Experience sections
document token and KV-cache effects per package); what's missing is making efficiency a
measured, gate-checked property of the whole loop rather than per-package documentation.

## Internal audit — what Xlaunch already has (verified this session)

**Strong foundations, ahead of most market entrants:**

- **Compaction** — `compaction-basic` (threshold-ratio driven, routed-model priced,
  overflow-retry), `command-compact` (`/compact`), `compaction-tool-result-pruner` (trim
  oversized tool results before summarizing; can avoid the summary call entirely).
- **Token measurement** — `token-meter`: replay-aware per-turn usage with cache
  read/write separation; consumed by UI chat/conversation/start packages. One measurement
  service (`ctx.tokenMeter`) prices compaction decisions.
- **Spill (output-as-file)** — `spill`/`spill-policy`/`spill-local`: oversized tool results
  stored via `ctx.spillStore`, replaced by head/tail preview + locator + retrieval guidance.
  Opt-in per deployment. This is the SOTA "output as file" pattern, already built.
- **Programmatic tool calling** — `code-runtime` + PTC mode in `tools`: `run_code` executes
  model-written TypeScript; intermediate values stay execution-local, only the outer result
  enters context. Matches Anthropic's code-execution API direction.
- **Just-in-time context** — `agent-instructions` (AGENTS.md chain, byte-budgeted, JIT
  deepening on fs touch, dedup), `file-reference` (@-mentions without content attach),
  `time-context`, `session-reference`.
- **Prefix-stability discipline** — system-prompt package documents KV-cache effects per
  section; every product-visible package README carries Token/KV effect sections. Web app
  composes tools per-preset (tool-count control).
- **Subagent fan-out** — `subagent` family with per-child model/provider/reasoning-effort
  selection (`modelSelectionSettings`), continuable background children, fork (context
  inheritance) vs spawn (fresh) — parent context stays isolated from child work.
- **Model routing** — `agent-default-model` (one process-wide default), per-subagent exact
  routes, evals catalog has per-category routes with evidence notes.
- **Durable execution** — `durable`: crash-safe journal, exactly-once admission,
  **BudgetLedger (hard-ceiling spend ledger — exists but has NO runtime consumer yet)**,
  step checkpointer.
- **Hooks** — Claude Code/Codex hook bridges (block/attach-context/stop).
- **Structured orchestration** — workflow tool, goal rounds, ralph loops, todo, plan-mode,
  worktree-isolation as harness skill.

**Gaps found (candidates for the roadmap — pending market research to prioritize):**

1. **No explicit cache breakpoints** — `llm-anthropic` never sets `cache_control`; caching
   is implicit (provider auto-caching or none). No cache-warming, no stable-prefix
   enforcement at the adapter layer, no measured hit-rate gate.
2. **BudgetLedger has no runtime consumer** — the hard-ceiling spend ledger exists but
   nothing wires live token-meter output into it; no session spend caps, no per-task cost
   gates in evals.
3. **No cost regression gates** — evals check correctness only; no eval asserts
   tokens-per-task stayed within budget, so efficiency regressions ship silently.
4. **Compaction summary is opaque** — `compaction-basic` replaces history with a summary,
   but there's no structured summary schema preserving decisions/errors/open threads
   (the part of the transcript that matters most for long tasks).
5. **No tool-result clearing** — once a tool result enters history it stays until
   compaction; Anthropic's context-editing (old tool_result clearing) has no equivalent.
6. **No learned/persistent memory** — AGENTS.md is static; no session-learned rules,
   no cross-session memory beyond the file chain. (Claude Code memory tool, Cursor rules.)
7. **No cheap-model step routing inside the loop** — routing exists at session/subagent
   granularity only; summarization and title generation resolve "the explicit pair or the
   logged `request/header`", i.e. they default to the main model's route unless the
   operator configures an override. There is no policy that automatically sends
   low-stakes steps (titles, summaries, transcript queries) to a cheap tier.
8. **Spill is opt-in, not default** — the best output-handling tool is off unless mounted.
9. **No tool-result pagination standard** — truncation exists (terminal utf8Tail, fetch
   cap) but no uniform `read_more`/offset protocol for tools.
10. **No token-efficiency telemetry over time** — token-meter measures live sessions; no
    persisted cost-per-task trends to prove modernization progress.

## Deliverable

`plan.md` in this folder: the phased, gate-checked modernization roadmap, each phase
ranked by measured token-cost impact, informed by the three research reports (SOTA
harnesses, efficiency-technique catalog, benchmark/cost teardown) landing alongside.

## Out of scope

Model training/fine-tuning; changing model prices; breaking the plugin contract for
existing compositions (all work must compose through existing seams).
