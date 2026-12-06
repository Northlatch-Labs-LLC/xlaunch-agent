# Plan: Modernize Xlaunch — the token-efficient agentic harness

**Mission:** 2026-10-17-modernize-token-efficiency · **Status:** plan (operator review)
**Evidence base:** `research/sota-harnesses.md`, `research/technique-catalog.md`,
`research/benchmarks-and-costs.md` (all primary-source-verified 2026-10-16), plus the
internal audit in `brief.md`.

## 0. The thesis the research supports

> **Cost-per-task is a harness property, not a model property.** The same model scores
> 74% at $2.36 or $11.84 per task depending on the harness around it (DeepSWE v1.1, 21
> models, one harness). Turn count and cumulative input tokens dominate the bill — a
> 2×-per-token pricier model ran *cheaper* at 11.5 vs 26.5 lead turns (Cognition,
> 3,000 sessions). Cache hits cost ~2.5–5% of input price, so harnesses are won or lost
> on cache architecture. Static context is the controllable cost: Cursor cut system
> prompt −66%, tool defs −60%, total tokens −46.9% via lazy loading — net −7% user cost
> with zero quality loss.

Xlaunch's position is unusual: it already owns the rare pieces (spill-to-file, PTC via
`run_code`, threshold compaction, JIT instruction deepening, per-subagent routing, a
single token-meter pricing every decision). The gaps are in **measurement,
cache architecture, defaults, and memory** — exactly the levers the research ranks
highest. The roadmap below closes them in impact order.

## 1. Ranked gap × evidence table

| # | Gap (verified in audit) | Evidence it matters | Est. impact |
|---|---|---|---|
| G1 | **No cost regression gate**: evals check correctness only; tokens-per-task can regress silently | Cognition/Cursor/Aider all publish cost columns; "cost-per-task is a harness property" | Enables everything else — you cannot manage what you do not gate |
| G2 | **No explicit cache breakpoints / cache policy** in `llm-anthropic` (no `cache_control` anywhere); no hit-rate telemetry | Hits = 2.5–5% of input price; Cursor's explicit breakpoints cut cold misses −20%; OpenAI's >90%-hit example uses breakpoints after tool results | Up to ~78–90% input-cost reduction at high reuse (OpenAI worked math); the single biggest lever |
| G3 | **BudgetLedger has no runtime consumer** — hard-ceiling spend ledger exists, nothing wires token-meter into it | Cognition routes on $/task; operators need caps | Small effort, unlocks operator trust + cost gates |
| G4 | **Spill (output-as-file) is opt-in** — the best output-handling pattern ships off | Anthropic: filter-before-context (10,000 rows → 5 seen); result bloat passes ~50K tokens through the model twice | Large on MCP-heavy compositions (55K–134K tokens of tool defs measured in the wild) |
| G5 | **No tool-result clearing / context editing** — results stay in history until compaction | Anthropic context editing: −84% tokens on 100-turn evals, +29% quality | Very large on long agentic sessions |
| G6 | **Tool catalog is static** — all tools' schemas ship in every request; no deferred loading / tool search | Anthropic Tool Search: 85% context reduction (77K→8.7K); Cursor lazy loading −46.9%; "most tools used in <20% of conversations" | Large for MCP-heavy users; nil for lean compositions |
| G7 | **No cross-session memory** — AGENTS.md chain is static; no learned rules/memory files | Every SOTA harness ships it (Anthropic memory tool, Codex Memories, Devin Agent Memory Repo + Dreaming, Cursor shared-context files) | Capability + efficiency (don't re-learn per session) |
| G8 | **Compaction summary is unstructured free text** — no schema preserving decisions/errors/open threads | Claude Code preserves "architectural decisions, unresolved bugs"; Cognition: dedicated compression model | Medium; protects long-horizon quality while compounding compaction savings |
| G9 | **No cheap-tier step routing policy** — titles/summaries default to the main route; sidekick tiering is manual | RouteLLM >2×; FrugalGPT up to 98%; Haiku-tier = ⅓ price at ~90% performance; Cognition Fusion: frontier score @ $1.35/task | Medium; multiplies with G7/G8 |
| G10 | **No token-efficiency telemetry over time** — token-meter is live-only; no persisted cost-per-task trends | Cursor tunes via production A/B; "you cannot manage what you don't measure" | Small effort; required for G1 and for proving this mission |

Non-gaps (already SOTA, keep): compaction engine + pruner, spill architecture, PTC
`run_code` (intermediates execution-local — the 98.7% pattern), JIT instructions,
subagent context isolation, per-subagent routing, token-meter single-fold accounting,
README token/KV discipline, hooks, worktree guidance, durable journal.

## 2. Phased roadmap (each phase: deliverable → gate → rollback)

### Phase A — Measure (G10, G1, G3) — "make cost visible and bounded"
1. **`evals` cost columns**: extend `checks`/report to record tokens and model-priced
   cost per task from `token-meter` projections; persist per-task records (JSONL) under
   the evals artifacts dir.
2. **Cost regression gate**: `evals alarm` grows a budget mode — a task category's
   mean cost-per-task may not exceed its recorded baseline by >N% (default 10%)
   without an explicit baseline re-record. Gate runs in CI beside correctness.
3. **Wire BudgetLedger to live spend**: a `spend-guard` plugin consumes
   `ctx.tokenMeter` projections per turn and enforces a configured session ceiling
   (soft-warn at 80%, hard-stop at 100% via the existing decision seam); operator opt-in
   config, base bundle ships it configured-but-generous.
4. **`xlaunch cost` report**: session/task/period token + cache-read/write + cost
   summary from the same fold; no new measurement code.
- **Gate:** evals suite reports cost columns; a seeded 20% cost regression fails the
  alarm gate; spend-guard blocks a mocked runaway session in a REAL composition test.
- **Rollback:** each piece is an additive package/flag; drop the row, nothing else
  changes.

### Phase B — Cache architecture (G2) — "the 5%-of-price lever"
1. **Cache breakpoints in `llm-anthropic`**: stable-prefix breakpoints after system
   prompt, after tool schemas, and after the Nth-most-recent tool result (OpenAI's >90%
   pattern); OpenAI adapter: stable `prompt_cache_key` per session; Gemini: rely on
   implicit caching, verify prefix stability.
2. **Cache telemetry**: token-meter already separates cacheRead/creation — add
   hit-rate + cold-miss counters per session and per task into Phase-A records. No
   vendor publishes production hit rates; Xlaunch measuring its own is a competitive
   dataset (Cursor publishes only a −20% miss delta).
3. **Prefix-stability lint** (the Manus anti-patterns, codified): a test-time checker
   that fails CI when a plugin injects to-the-second timestamps or per-request random
   ids into the durable prefix (the harness already had one such bug class in its
   history — time-context).
4. **TTL keepalive option**: Aider's keepalive-ping pattern, opt-in for long thinking
   gaps (5-min TTL lapses are real in production).
- **Gate:** fixture session over a mocked adapter asserts ≥N breakpoints in expected
  positions and zero prefix rewrites between consecutive turns; hit-rate telemetry
  visible in `xlaunch cost`; lint catches a seeded timestamp bug.
- **Rollback:** breakpoints are additive request fields behind config (`cachePolicy:
  'auto' | 'off'`), default auto, one-line revert.

### Phase C — Defaults that save tokens (G4, G6) — "ship the SOTA posture on"
1. **Spill on by default in base bundle** (`spill-policy` with generous
   `maxInlineBytes`), replacing raw floods with preview+locator; keep opt-out.
2. **Tool-search/deferred loading for MCP**: schemas over a configurable token budget
   (default ~10K, per Anthropic's threshold) load name+description first and expand
   full schemas on demand (Tool-Search pattern; respects the existing tool seam and
   cache-stability rule — deferred definitions append, never reorder).
3. **System-prompt diet pass**: apply Cursor's checklist to Xlaunch's own prompt stack
   (measure, trim, lazy-load, re-measure); target −30% static prompt tokens with a
   snapshot-pinned quality check.
- **Gate:** REAL composition: oversized tool result spills to locator (no flood);
  60-tool MCP fixture serves ≤10K schema tokens before expansion with a golden
  accuracy check on the deferred-expansion path; prompt-diet snapshots green.
- **Rollback:** all three are bundle rows/config; flip back per deployment.

### Phase D — Context lifecycle (G5, G8) — "clear stale, summarize what matters"
1. **Tool-result clearing**: after a configurable recency window (and only below the
   compaction threshold), replace stale `tool_result` content with a one-line
   stub + spill locator (never delete — replay stays deterministic via the log;
   this is presentation-layer like compaction). Mirror Anthropic's context-editing
   semantics; wire the same `[neutralized]`-style model-visible notice.
2. **Structured compaction summaries**: schema the summary (goal state, decisions,
   unresolved errors, open threads, key file paths + line anchors); provider-agnostic
   prompt + parser; replay-safe (summary is a log event, same as today).
3. **Compaction-time route hint**: summaries may run on a configured cheaper route
   (G9 hook) — explicit config, defaults to current behavior.
- **Gate:** long-session fixture: clearing at threshold frees ≥40% projected tokens
  with correctness unchanged on a golden continuation; structured summary preserves
  seeded decisions/errors verbatim; A/B of compaction quality on the evals corpus.
- **Rollback:** clearing is config-off-able per deployment; summaries degrade to
  today's free text if the schema is dropped.

### Phase E — Memory + routing (G7, G9) — "stop re-learning, pay cheap for the easy parts"
1. **Memory tool (file-based)**: `ctx.memory` service — a bounded markdown memory
   directory per workspace (Devin's Agent Memory Repo pattern: index + one-line
   entries with source-session links; optional nightly consolidation pass = "Dreaming"
   on the goal-round driver). Model-visible tools: remember/recall/list; byte-budgeted
   like agent-instructions.
2. **Cheap-tier step policy**: one config (`stepRouting`) mapping purposes
   (session-title, compaction-summary, memory-consolidation, transcript-search) to
   cheap routes by default; falls back to the logged route like today.
3. **Delegation-timing guidance**: fold the Cognition finding (hand off first, not
   often) into the subagent tool's prompt guidance and the workflow skill; measure
   effect on the evals corpus (turns-per-task before/after).
- **Gate:** memory survives session restart in a REAL composition (write → new
  session → recall); byte budgets hold; stepRouting demonstrably sends title/summary
  traffic to the cheap route in logs; evals cost columns show the delta.
- **Rollback:** memory is a bundle row; stepRouting defaults to current behavior.

## 3. What success looks like (measured, not claimed)

- **North-star metric: mean cost-per-task on the evals corpus**, tracked from Phase A
  onward. Target: **−30% within two phases of Phase B/C shipping**, with correctness
  flat or better (each phase carries its own quality gate — efficiency never trades
  away correctness silently).
- Secondary: cache hit-rate % (self-measured, unpublished anywhere else), turns-per-task
  on delegation-guided runs, static-context tokens per request.
- Publish the numbers (redacted as needed) — the research shows cost-per-task data is
  the rarest artifact in the market; owning a measured methodology is positioning.

## 4. Sequencing and budget

Phases are strictly value-ordered and independently shippable: A (measure) is the
prerequisite and cheap; B is the biggest single lever; C ships posture defaults; D and E
compound. Suggested operator checkpoint after each phase gate. No phase breaks plugin
contracts; every behavior change is a bundle row or config with the old behavior one
flag away.

## 5. Explicit non-goals

Fine-tuning/training models; competing with Cursor's cloud-fleet orchestration (Xlaunch's
subagent+workflow+goal stack already covers the pattern); ACP client work (tracked
elsewhere); any change that weakens the untrusted-content boundary shipped in
2026-10-16-untrusted-content-boundary (efficiency work must compose with the guard).
