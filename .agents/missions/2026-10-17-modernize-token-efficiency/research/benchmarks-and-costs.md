# Research: Agentic Coding Benchmarks & Costs (verified Oct 2026)

Delivered by research agent f667b2ec, 2026-10-16. Method: `web_search` unavailable;
~25 direct `web_fetch` calls to primary sources (swebench.com, aider.chat, tbench.ai,
anthropic.com, cognition.com, cursor.com, deepswe.datacurve.ai, metr.org, arxiv.org,
platform.claude.com, GitHub raw), each cited with access date.

## 1. SWE-bench Verified — scores and costs

| System / model | Score | Cost | Source, date |
|---|---|---|---|
| Claude Opus 4.5 | "state-of-the-art" (exact % only in chart image) | not published | anthropic.com/news/claude-opus-4-5, 2025-11-24 |
| Claude Sonnet 4.5 | 77.2% (10-trial avg, minimal 2-tool bash+edit scaffold, 200K thinking); 78.2% @1M ctx; 82.0% high-compute (parallel sampling + rejection sampling) | not published | anthropic.com/news/claude-sonnet-4-5, 2025-09-29 |
| GPT-5.1-Codex-Max | 76.5% (thinking=high), 77.9% (xhigh), self-reported | not published | via simonwillison.net, 2025-11-19 |
| Gemini 3 Pro | 76.2% | not published | same, 2025-11-19 |
| mini-swe-agent (bash-only, ~100 lines) | >74% | no cost published | github.com/SWE-agent/mini-swe-agent |
| Agentless (historical) | 32.0% SWE-bench Lite | **$0.70/instance** | arxiv.org/abs/2407.01489, 2024-07 |

**No frontier vendor publishes per-instance/per-run cost for Claude Code, Codex CLI,
Devin, Cursor, or Factory on SWE-bench Verified.** Anthropic's footnote shows vendor
"model scores" use a minimal custom scaffold, not the Claude Code product.

### Published-cost leaderboards (the real cost data)

**Aider polyglot (225 exercises, results Jun–Aug 2025):** gpt-5 high 88.0% @ $29.08/run
($0.129/case), 2.68M/2.62M tokens, 194s/case; gpt-5 medium 86.7% @ $0.079/case; gpt-5 low
81.3% @ $0.046/case; o3-pro 84.9% @ $0.65/case. Raw token counts published per run.
Pricing "best efforts."

**DeepSWE v1.1 (Datacurve, 113 long-horizon tasks, all on mini-swe-agent, updated
2026-09-22)** — best same-harness cost-per-task comparison:
- gpt-6-astra xhigh 74%±3 @ **$4.43/task**; gemini-3.8-flash high 74%±1 @ **$2.36**;
  claude-opus-5 max 74%±4 @ **$11.84**
- glm-5.3-flash max 63% @ $0.24; gpt-5.6-luna max 67% @ $0.61; deepseek-v4-pro 63% @ $1.67
- **At equal score (74%), $2.36–$11.84/task — a 5× cost spread from model choice alone,
  in an identical ~100-line harness.**

**Cognition FrontierCode 1.1 Extended (updated 2026-08-07):** Fable 5 xhigh 64.9 @
$10.53/task; Opus 5 medium 63.6 @ $3.51; **Devin Fusion (routed harness) 63.1 @ $1.35**;
Grok 4.5 high 56.6 @ $1.09. Fusion claims frontier-level score at ~60% lower cost.

## 2. Terminal-Bench / OSWorld

Terminal-Bench 2.0 (2025-11-07): Codex-Max 58.1%, Gemini 3 Pro 54.2%, Sonnet 4.5 42.8%.
TB 4.0 current; its leaderboard has per-run **cost and token columns** but is JS-rendered
(unreadable via text fetch). TB integrity policy vs reward hacking adopted 2026-04-19.
OSWorld: Sonnet 4.5 61.4%. DeepSWE audit: SWE-bench Pro verifier has 8% FP / 24% FN.

## 3. Token-consumption studies

- **Aider** publishes raw tokens per run (~2.5–2.8M prompt tokens per 225 cases
  regardless of effort; effort moves completion tokens 0.78M→2.62M). Repo-map default
  **1k tokens**, dynamic. Diff edit formats = "far fewer tokens" than whole-file.
- **Anthropic multi-agent**: agents ~4× chat tokens; multi-agent ~15×; token usage
  explains 80% of BrowseComp variance; effort-scaling rules (simple=1 agent/3–10 calls;
  complex=>10 subagents).
- **Cursor harness postmortem (2026-09-23)** — the single most relevant engineering
  artifact: trimmed system prompt **−66%**; dynamic MCP-tool loading cut total tokens
  **−46.9%** in MCP sessions; offloading built-in tool defs cut static tool-description
  tokens **−60%**; explicit cache breakpoints cut cold-cache misses **−20%**; line numbers
  only every 10th line cut cache-read tokens −1.6%; **net ~7% user cost reduction, no
  quality loss**. Most tools are used in <20% of conversations. A/B tests on production
  traffic beat offline evals for harness tuning.
- **Cognition 3,000-session decomposition (2026-07-13)**: Fable+Sidekick $1.86/run (score
  60.7) vs pure Fable $4.03 (60.8) vs pure Opus $3.06 (55.4). The cheaper run's lead took
  **11.5 turns vs 26.5** and read **545k vs 1,679k cumulative input tokens**; both
  delegated ~3×/run — the difference is *when* (81% of cheap runs the lead never edited
  code vs 24%). **Delegation timing beats delegation count.**
- Task-shape: SWE-bench Verified prompts avg 1,700 chars/10-line solutions; DeepSWE
  2,158 chars/668 LOC/7 files — longer horizons shift spend from prompt to exploration.

## 4. Economics

- **METR** (arXiv:2503.14499, 2025-03-19): 50%-success task length doubles every ~7
  months; Time Horizon 1.1 (2026-01-29): ≥2023 doubling 130.8 days. Opus 4.5 = 320-min
  50% horizon. Scaffold choice moves measured capability ~25–35%.
- **Prices**: Opus 4.1 $15/$75 → Opus 4.5 $5/$25 (3× input cut in one release, 2025-11-24).
  Current (2026-10): Fable 5.1 $10/$50, Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, **Haiku 5.5
  $0.10/$0.50**. Vendor-quoted: Copilot "cutting token usage in half"; "up to 65% fewer
  tokens" (iRen).
- No standalone 2025–2026 peer-reviewed agent-efficiency paper; the economics live in
  engineering blogs (explicit gap).

## 5. Harness postmortems

- **Anthropic context engineering**: sub-agents explore with "tens of thousands of
  tokens" but return "1,000–2,000 token" summaries; JIT retrieval (grep/glob) beats
  precomputed indexes — Claude Code "bypasses stale indexing and complex syntax trees";
  tool-result clearing is the cheapest lever.
- **Sonnet 4.5 methodology**: minimal 2-tool scaffold + one prompt nudge reached 77.2% —
  benchmark scores are harness-as-much-as-model.
- **Cognition**: sidekick keeps its own cached context; model switches done during
  compaction to hide the cache miss; "most cached inputs only have a 5-minute expiry";
  "-62% by delegating the test run, not the code."
- **Aider**: cache keepalive pings every 5 min to hold Anthropic's TTL.
- **mini-swe-agent**: ~100-line bash-only agent >74% — harness simplicity costs little
  at the frontier.

## 6. Cache hit-rate economics

Published cache *pricing* (2026-10): hits are **2.5–5% of input price** (Opus 5.5
$0.20 vs $4.00 = 5%; Fable 5.1 $0.25 vs $10 = 2.5%); 5-min writes 1.25×, 1-hour writes 2×.
Published hit-*rate* numbers: essentially none (Cursor's −20% cold misses is a delta, not
a rate). **This number does not exist publicly** — closest evidence: Cursor's spend chart
(cached input dominates production spend), Cognition's Fusion architecture designed
around avoiding cross-model cache misses, Aider's keepalive pings existing because the
5-min TTL lapsed in real sessions.

## Key findings: what makes harnesses cheap per task

1. **Same model, same score, 5× cost spread is normal** — cost-per-task is a harness
   property, not a model property.
2. **Turn count and cumulative input tokens dominate the bill** — the 2×-per-token
   pricier model cost less at 11.5 vs 26.5 turns. Per-token price is the wrong metric.
3. **Delegation timing beats delegation count** — hand off first, not often.
4. **Frontier intelligence is an efficiency multiplier** — smarter leads write spec-briefs,
   dumber leads micromanage; cheap sidekicks do mechanical work.
5. **Static context is the controllable cost** — Cursor: −66% system prompt, −60% tool
   defs, −46.9% lazy loading = −7% total, no quality loss.
6. **Cache behavior is architectural** — hits ~5% of input; 5-min TTL shapes design;
   explicit breakpoints −20% cold misses; cross-model routing without cache planning is
   "a very expensive price."
7. **Model improvement is the biggest long-run lever** — 3× Opus price cut in one
   release; 50–65% fewer tokens per task vendor-quoted; METR ~4–6 month doubling.
8. **Verification cost is the biggest hidden line item** — delegate the test run, not
   the code; clean-environment grading to stop reward hacking.
