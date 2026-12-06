# Research: Token-Efficiency Technique Catalog (verified Oct 2026)

Delivered by research agent 1df645ba, 2026-10-16. Method: `web_search` unavailable
(empty `EXA_API_KEY`); all items verified by direct `web_fetch` of primary sources
(~18 fetches: vendor docs, engineering blogs, arXiv abstracts). Items not verified
in-session are flagged.

## 1. Context engineering fundamentals

**Smallest high-signal token set / just-in-time retrieval** — Anthropic, "Effective
context engineering for AI agents" (2025-09-29). Context as finite attention budget;
context rot degrades recall as tokens grow. JIT strategy: keep lightweight identifiers
(paths, queries, links), load data at runtime via tools. Claude Code hybrid: CLAUDE.md
upfront, glob/grep for the rest, bash `head`/`tail` analyzes large data without loading
full objects. Trade-off: runtime exploration is slower than pre-computed retrieval;
under-prompted agents waste context chasing dead ends.
https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents

**Tool-definition cost discipline (OpenAI)** — tool definitions live in the cached
prefix: keep names/descriptions/schemas/ordering stable; disable with
`tool_choice:"none"` instead of removing; restrict with `allowed_tools`; discovered tools
(defer_loading) append at the end so they don't invalidate the reusable prefix.
https://developers.openai.com/api/docs/guides/prompt-caching

## 2. Prompt caching economics

- **Anthropic**: explicit `cache_control` breakpoints, 5-min or 1-hour TTL. Cached input
  $0.30/MTok vs $3.00 uncached on Sonnet = **10× spread (90% discount)**.
  https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- **OpenAI**: default-on, cached input "discounted up to 95%." GPT-5.6+: reads at 0.1×
  uncached input, writes at 1.25×; GPT-6.1 Sol reads at 0.05×. Worked math: write once +
  reuse once = 1.35× vs 2× uncached; over 10 requests **2.15× vs 10× = 78% input-cost
  reduction**. Min cacheable prefix 1,024 tokens (GPT-5.6+); ≤4 cache writes/request;
  explicit-only mode. Published deployments: ~70% hit rate (single-turn with breakpoint
  after rubric), **>90%** (multi-turn agent with breakpoints after tool results).
- **Gemini**: implicit caching default-on (2.5+); min prefix 2,048 (2.5 Pro/Flash) or
  4,096 (3.x/4). Gemini 4 Argon cached $0.10–0.20 vs $2.00–4.00 input → cached ≈ **5% of
  input price**. https://ai.google.dev/gemini-api/docs/caching
- **Preconditions (all vendors)**: exact prefix match; one changed token invalidates
  everything after. OpenAI's "minimum cacheable length cost trap": a prefix just below
  minimum can cost more uncached than a longer cached one; break-even
  L = M·(r + (w−r)/N) — with M=1024, r=0.1, w=1.25, N=10, expanding a ≥221-token prefix
  to 1,024 is cheaper.

## 3. Compaction / summarization

**Claude Code auto-compact** — summarizes preserving architectural decisions, unresolved
bugs, implementation details; discards redundant tool outputs; resumes with compressed
context + 5 most recently accessed files. Tuning: maximize recall first, then precision;
over-aggressive compaction loses context whose importance appears later.

**Context editing / tool_result clearing** — Anthropic (2025-09-29): clears stale tool
calls/results near the limit. Measured: **+29%** performance alone; memory tool + editing
**+39%**; 100-turn web-search eval completed otherwise-failing workflows with **−84%
token consumption**. https://claude.com/resources/articles/context-management

**Server-side compaction (OpenAI Responses API)** — `context_management` with
`compact_threshold` triggers mid-stream compaction; opaque encrypted compaction item
carries prior state + reasoning; standalone `/responses/compact` endpoint. Caveat:
compaction rewrites the prefix → first request after reuses less cache; "fewer input
tokens can still save money even when the cache-hit rate falls."
https://developers.openai.com/api/docs/guides/compaction

**Summarization quality** — recall-then-precision tuning; preserve decisions/state, drop
verbose tool output; never remove tools mid-task — **mask, don't remove** (editing the
tools list invalidates cache and confuses the model).

**Prompt compression (research)** — LLMLingua (Microsoft, EMNLP 2023): up to **20×**
compression with little loss on GSM8K/BBH/ShareGPT; needs a scoring LM; per-turn
recompression breaks KV-cache prefixes. https://arxiv.org/abs/2310.05736

## 4. KV-cache-aware design (Manus, 2025-07-18)

- KV-cache hit rate is "the single most important metric for a production-stage AI
  agent" — Manus's average input:output ratio is **100:1**, so prefill dominates cost.
- Cached $0.30 vs $3.00/MTok = 10× spread.
- **Anti-patterns (named)**: a timestamp — especially to-the-second — at the start of
  the system prompt kills hit rate; a single-token prefix difference invalidates
  everything after it.
- **Rules**: stable prefix; append-only context (never rewrite earlier turns);
  mask-don't-remove for tools; filesystem as extended context (NOTES.md pattern).
- Multi-turn economics: preserve history so the reusable prefix grows; stable
  `prompt_cache_key` (~15 req/min per key; overflow routing costs hits); `prewarm:true`;
  cache lifetime 30 min (GPT-5.6+), up to 24h earlier.
  https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus

## 5. Tool output handling (measured bloat)

- **Definition bloat**: 5 MCP servers = 58 tools ≈ **55K tokens** before the
  conversation starts (GitHub 35≈26K; Slack 11≈21K; Jira alone ≈17K); Anthropic saw
  **134K tokens** of tool definitions before optimization.
  https://www.anthropic.com/engineering/advanced-tool-use
- **Result bloat**: a Drive→Salesforce transcript copy passes a 2-hour meeting
  (~50K tokens) through the model **twice**.
  https://www.anthropic.com/engineering/code-execution-with-mcp
- **Truncation**: head/tail + targeted queries instead of full loads.
- **Output-as-file**: `fs.writeFile('./workspace/leads.csv')` + path/reference back;
  subagents "store work in external systems, pass lightweight references back to the
  coordinator" (avoids the "game of telephone").
- **Filter-before-context**: fetch 10,000 rows, filter in sandbox, agent sees **5 rows**.
- **Pagination/level-of-detail**: `search_tools` detail-level parameter (name only /
  name+description / full schema); regex/BM25 tool search expands on demand.

## 6. Programmatic approaches

- **Code execution with MCP** (Anthropic, 2025-11-04): MCP tools as a code API; results
  processed in sandbox; only stdout enters context. Tool definitions 150,000 → 2,000
  tokens = **98.7% reduction**. Side benefits: PII tokenization outside the model,
  loop/conditional logic without extra inference passes, state persistence, agent-authored
  skills.
- **Cloudflare Code Mode**: same insight, independent implementation (reduction figure
  unverified).
- **Programmatic Tool Calling** (Anthropic, 2025-11-24): 43,588 → 27,297 tokens =
  **37% reduction** on complex research; 200KB expense line-items → 1KB of results;
  knowledge-retrieval accuracy 25.6%→28.5%, GIA 46.5%→51.2%. Preconditions: ≥3 dependent
  calls, large intermediates, parallel fan-out (20+ calls in one code block eliminates
  19+ inference passes); pointless for single lookups.
- **Tool Search Tool** (same post): `defer_loading` + regex/BM25; ~500 upfront + ~3K
  loaded vs ~72K definitions = **85% reduction** (77K→8.7K before work begins);
  comparison preserved 191,300 vs 122,800 tokens; MCP-500 accuracy Opus 4 49%→74%, Opus
  4.5 79.5%→88.1%. Does not break prompt caching. Recommended at >10K definition tokens
  or 10+ tools; not for <10 tools.
- **Tool Use Examples**: `input_examples` in schemas — accuracy 72%→90% on complex
  parameters; costs extra definition tokens.
- **Response prefilling**: steering tool, not a savings lever (prefilled text bills as
  output). (Savings unverified.)

## 7. Model routing

- **RouteLLM** (LMSYS/Berkeley, arXiv 2406.18665): learned routers strong-vs-weak per
  query; **>2× cost reduction** without quality loss; routers transfer across model
  pairs. https://arxiv.org/abs/2406.18665
- **FrugalGPT** (Stanford, arXiv 2305.05176): cascade + rejection scorer; matches GPT-4
  with **up to 98% cost reduction**, or +4% accuracy at equal cost.
  https://arxiv.org/abs/2305.05176
- **Tiered orchestration in production** (Anthropic): "Sonnet 4.5 breaks down a complex
  problem, then orchestrates a team of multiple Haiku 4.5s to complete subtasks in
  parallel." Haiku 4.5: $1/$5 per MTok (⅓ Sonnet 4 price, >2× speed), 73.3% SWE-bench
  Verified, "90% of Sonnet 4.5's performance" (Augment agentic-coding eval). Gamma:
  Haiku 4.5 beats their premium model 65% vs 44% on slide-text instruction following.
  https://www.anthropic.com/news/claude-haiku-4-5
- **Frontier-efficiency lever** (Opus 4.5, 2025-11-24): $5/$25 vs $15/$75 Opus 4.1;
  customer reports: GitHub Copilot "cutting token usage in half"; "up to 65% fewer
  tokens" at higher pass rates (iRen); Cursor "beats Sonnet 4.5... using fewer tokens";
  effort parameter: same quality at lower effort, "dramatically more efficient." Plus
  50–75% fewer tool-calling/build errors (fewer retry loops).
  https://www.anthropic.com/news/claude-opus-4-5

## 8. Batch / speculative

- **Batch APIs, 50% discount at all three majors**: OpenAI Batch (24h window, 50K
  requests/200MB), Anthropic Message Batches ("cutting costs by 50%"), Gemini Batch
  (50%). Precondition: latency-tolerant work (evals, classification, nightly runs).
- Prompt-caching-across-batch interplay: unverified (docs silent).
- Flex/low-priority tiers: Gemini Flex exists (discount % not captured); OpenAI flex
  processing doc 404'd (unverified).
- Background execution: throughput/rate-limit headroom, not per-token price.

## 9. Fine-tuned small models for agentic subtasks

- **xLAM** (Salesforce, arXiv 2409.03215): 1B–8×22B action models; **1st place Berkeley
  Function-Calling Leaderboard, beating GPT-4 and Claude-3 on tool use** — canonical
  result that small fine-tuned models match frontier on narrow agentic subtasks.
- **"SLMs are the Future of Agentic AI"** (NVIDIA, arXiv 2506.02153): agentic systems
  invoke few specialized tasks repetitively → SLMs "sufficiently powerful, inherently
  more suitable, and necessarily more economical" for most invocations; heterogeneous
  multi-model stacks are the natural design.
- **Deployed anchor**: Haiku 4.5 = this thesis productized (⅓ price, ~90% of Sonnet 4.5
  coding performance).

## Cross-cutting caveats

- Multi-agent buys capability with tokens: ~**4×** chat, ~**15×** multi-agent (Anthropic)
  — justified where value is high (+90.2% research eval; token usage explains 80% of
  BrowseComp variance). Parallel tool calling cut research time up to 90%; rewriting a
  flawed MCP tool description cut later agents' task time **40%**.
- Compaction/truncation trade cache reuse and recall for tokens.
- Tool examples and Tool Search are net-positive only above stated thresholds.

## Headline numbers for ranking

code-execution-with-MCP **98.7%** tool-definition reduction · context editing **84%**
token reduction (100-turn search) · Tool Search **85%** context reduction · FrugalGPT
**98%** cost match-of-GPT-4 · prompt caching **78–90%+** input-cost reduction at high
reuse (0.05–0.1× cached-read pricing) · batch **50%** · PTC **37%** · Haiku-tier routing
~**⅓ price at ~90% performance**.
