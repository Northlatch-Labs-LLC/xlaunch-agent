# Research: State of the Art — Agentic LLM Harnesses (Oct 2026)

Delivered by research agent c4fc4111, 2026-10-16. Method: session `web_search` provider
was down (empty `EXA_API_KEY`); every fact comes from direct `web_fetch` of primary
sources (~30 fetches, all cited inline in the original). One item flagged unverified:
OpenAI's GPT-5.1-Codex-Max blog (403 on fetch) — its 77.9% SWE-bench and compaction
claims are OpenAI-claimed only.

## 1. Anthropic — Claude Code, Claude Agent SDK, API context stack

**Context management.** Three published layers: (a) Claude Code compaction — summarizes
near the limit, preserving "architectural decisions, unresolved bugs, and implementation
details," then continues with "the compressed context plus the five most recently accessed
files" (Effective context engineering for AI agents, 2025-09-29). (b) Platform **context
editing** (beta): "automatically clears stale tool calls and results from within the
context window when approaching token limits." (c) Platform **compaction API** with
published modes: on-demand, keep-recent-turns, background, keep-thinking-blocks-valid,
threshold compaction. Sonnet 4.5 adds built-in context awareness (token tracking).

**Memory.** Memory tool (public beta): file-based, client-side, dedicated memory directory,
CRUD ops across conversations. Agent SDK design: "the folder and file structure of an agent
becomes a form of context engineering."

**Numbers.** Memory tool + context editing: **+39%** over baseline (internal agentic-search
eval); context editing alone **+29%**; 100-turn web-search eval with context editing:
workflows otherwise failing succeeded with **−84% token consumption**. Multi-agent
research: Opus-4 lead + Sonnet-4 subagents beat single-agent Opus 4 by **90.2%**; token
usage alone explains **80%** of BrowseComp variance; agents use ~**4×** chat tokens,
multi-agent ~**15×**; 3–5 parallel subagents cut research time up to **90%**; rewriting a
bad MCP tool description (by a tool-testing agent) cut task time **40%**. SWE-bench
Verified: Sonnet 4.5 **77.2%** (10-trial avg, 200K thinking, minimal bash+edit scaffold);
**82.0%** with parallel test-time compute + rejection sampling.

**Tool design.** Minimal viable tool set ("bloated tool sets" = named failure mode);
token-efficient results; just-in-time retrieval via grep/glob. API primitives: **tool
search tool** ("scale to hundreds or thousands of tools by letting Claude search your tool
catalog and load only the tools it needs"); **programmatic tool calling** ("call your
tools from code in the code execution container, cutting model round trips and token use").
KV-cache friendliness is a first-class docs track with cache diagnostics.

**Orchestration.** Subagents (own context windows), agent teams, cross-session messaging,
dynamic workflows, worktree isolation, hooks, scheduled tasks, goals, headless mode.
Agent SDK exposes the same loop (gather context → act → verify → repeat).

## 2. OpenAI — Codex CLI / Agents SDK

Codex CLI open source (Rust, Apache-2.0); CLI + IDE + desktop + cloud. AGENTS.md context,
skills, plugins, MCP, hooks, git worktrees for parallel chats. Subagent docs name **"context
pollution" and "context rot"** as the enemy, mitigated by subagents that "return summaries
instead of raw intermediate output." **Goal mode** (`/goal`): outcome + constraints +
verification criteria, pausable. Agents SDK has a **tool output trimmer** extension and
sandbox-agent Compaction capability class. Unverified: GPT-5.1-Codex-Max (Nov 2025)
claimed 77.9% SWE-bench Verified with a new **compaction** mechanism for beyond-one-window
work.

**Memory.** Codex Memories (off by default): memory files under `~/.codex/memories/` with
summaries, durable entries, evidence links; secret redaction; background consolidation with
configurable extract/consolidate models; skipped when rate-limit headroom is low.

**Orchestration.** Subagent workflows on by default: parallel specialized agents,
per-agent model + reasoning-effort overrides, TOML-defined custom agents (`worker`,
`explorer` built-ins), concurrency caps, sandbox/approval inheritance. SDK layer:
handoffs, guardrails, sessions (SQL/Redis/Mongo/encrypted), agents-as-tools, sandbox
agents with isolated resumable workspaces, tracing.

## 3. Google — Gemini CLI → Antigravity

Gemini CLI replaced by **Antigravity CLI** (2026-06-18) for unpaid users; Gemini CLI "not
optimized for Gemini 4 Argon." Antigravity = App + IDE + CLI + Extensions + SDK.
**Automatic token caching** (API-key/Vertex): reuses system instructions and context,
savings visible in `/stats`. Hierarchical GEMINI.md; checkpointing; experimental: Auto
Memory, git worktrees, plan mode with model steering, subagents + remote subagents, hooks,
policy engine, model routing.

## 4. Cursor

**Cursor Projects** (2026-09-10): coordinator agent that "doesn't write code itself; it
plans the work, delegates it to agents that implement it" — up to thousands of parallel
subagents on a cloud machine; local agents when testing needs the user's machine.
**Shared context**: per-Project files sync across machines; when one agent learns how to
test a service, "every future agent can use those instructions." Subscriptions: watch
Slack, run on schedule, follow PRs. Cloud agents: Environments API (beta), up to 300
repos/environment, iOS remote control, Rollouts + Security Review bots, Origin marketplace.
Published context numbers are indirect (Replit: 9%→0% edit error rate on Sonnet 4.5).

## 5. Cline / Roo Code

Cline: `spawn_agent` subagents (own context, built-in tools only, nestable, one approval
covers the subagent's actions), **Agent Teams** + **Kanban** ("multiple coding agents in
parallel with isolated git worktrees"). **Memory Bank**: hierarchical markdown
(projectbrief/activeContext/progress) loaded via rules. Context discipline user-mediated
via @-mentions. Roo Code **shut down 2026-05-15** → ZooCode fork; durable contribution was
persona-scoped Modes.

## 6. OpenHands

Pivoted to **Agent Canvas**: self-hosted control center running OpenHands, Claude Code,
Codex, Gemini, Pi, OpenCode, "any ACP-compatible agent" across local/Docker/VM/cloud.
Agent Server (REST, multiple agents per machine) + automation server (Slack/GitHub/Linear
triggers); per-conversation Docker sandbox; worktrees recommended. The open-source layer
became a **multi-agent router over other vendors' harnesses**.

## 7. Aider

Context-management purist. **Repo map**: tree-sitter symbols, graph-ranked over dependency
edges, fitted to token budget (default **1k tokens**, dynamically resized). **Edit
formats** as the token lever: whole / diff (SEARCH/REPLACE) / diff-fenced / udiff; "models
that use one of the diff formats are much more efficient, using far fewer tokens."
Exercism-133 leaderboard (2025-04-12): o1 + claude-3.5-sonnet 84.2% with `diff`, ~99%
edit-format compliance. 6.8M installs, ~15B tokens/week. Development dormant (docs still
recommend Claude 3.7-era models).

## 8. Devin (Cognition) / Factory

**Devin: anti-multi-agent.** "Don't Build Multi-Agents" (2025-06): "share context, and
share full agent traces, not just individual messages"; "actions carry implicit decisions";
parallel subagent writers are fragile. Long-horizon prescription: a dedicated **compression
model** summarizing action history (including fine-tuned small models). **Devin Memory**:
persistent **git repo of markdown notes**, `MEMORY.md` index, one-line entries with source
session links; concurrent-session merges with stale-write rejection; **Dreaming** — a
~daily background session that consolidates, prunes, re-indexes. Open **Agent Memory Repo**
spec. Devin 2.2 (2026-02), SWE-1.6 preview, Devin Desktop (2026-06).

**Factory Droid.** Model-independent (BYO). Subagents = custom droids (markdown + YAML:
system prompt, model `inherit`/pinned, **enforced tool policy** read-only/edit/execute/
web/mcp); every invocation runs a **fresh context window**; built-ins `worker`/`explorer`;
complexity-to-model routing (light/medium/heavy); background tasks with TaskOutput/TaskStop
and resumable ids. Missions (multi-agent SDLC automations), Droid Computers, OpenCompute.

## 9. Framework layer

- **smolagents** (HF): `CodeAgent` writes actions as Python — cited **30% fewer steps**
  (fewer LLM calls); core <1,000 lines; sandboxed exec (E2B/Modal/Docker; local executor
  "not a security boundary").
- **LangGraph**: durable execution, human-in-the-loop interrupts, short/long-term memory;
  **Deep Agents** = planning + subagents + file-system-as-memory (framework layer
  converged on Anthropic's harness pattern).
- **AutoGen: archived** → Microsoft Agent Framework 1.0 (A2A + MCP interop).

## Cross-cutting state of the art

1. **The context playbook is standardized**: (i) clear stale tool results (Anthropic
   context editing: +29%/+39% quality, −84% tokens); (ii) threshold/background compaction
   as an API primitive; (iii) subagents as context firewalls ("return summaries instead of
   raw intermediate output"); (iv) file-system/git-as-memory — Devin's Agent Memory Repo
   with nightly "Dreaming" consolidation and merge semantics is the most mechanically
   distinct variant.
2. **Tool-count reduction moved to the API layer**: Anthropic tool search (load only
   needed tools from 1000s) + programmatic tool calling mirror smolagents' code-actions
   result (30% fewer steps). Industry moved from "more tools" to "fewer, composable,
   in-container tools."
3. **Orchestration split into two camps**: aggressive parallel fan-out (Cursor
   coordinator + thousands of subagents; Anthropic +90.2% at 15× tokens) vs Cognition's
   single-threaded linear agent + compression model. Worktrees are the universal isolation
   primitive.
4. **KV-cache-friendly design is explicit surface area**: cache diagnostics docs, `/stats`
   cache visibility, cache-aware prompt ordering.
5. **Published numbers are first-party and eval-specific**; cross-harness cost-per-task
   comparisons remain largely unpublished (Anthropic's 4×/15× multipliers are the
   exception) — a measurement gap Xlaunch can fill for itself.
6. **Consolidation**: AutoGen archived, Roo Code shut down, Gemini CLI sunset, OpenHands
   repositioned, Aider dormant. Market concentrated: Anthropic, OpenAI, Cursor, Cognition,
   Factory, Google — with Cline the main open-source IDE agent and ACP emerging as the
   vendor-neutral protocol layer.
