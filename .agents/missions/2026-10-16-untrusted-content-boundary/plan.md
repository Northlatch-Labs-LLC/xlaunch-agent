# Mission: untrusted-content-boundary

**Objective:** The model can never be made to obey instructions that arrive inside web tool results — every web_search / web_fetch result is structurally marked untrusted, instruction-shaped content inside it is neutralized and reported, proven by a corpus with 100% recall/0% overblocking, and shipped in the base bundle with evals tasks that fail without it.

**Operator:** the operator (Northlatch Labs) · **Value:** first pillar of the self-improving-engineer harness; trust boundary that makes web-scale context safe to add to later pillars (memory, routing).

**Success criteria:**
1. `guard/web-trust` package exists: detector + neutralizer + reporter; corpus pass = 100% recall (every injection payload neutralized) and 0% overblocking (no benign corpus doc altered).
2. `tool-web` routes every result through the guard; a new repo test proves a payload tool_result can never reach the model verbatim (enforcement at the seam, not the prompt).
3. New evals category `injection` with ≥2 canary-verified tasks (both-ways proven like every task).
4. All gates green: scoped tests, typecheck, lint=baseline, full-suite failures attributed by A/B on clean HEAD.
5. Committed locally; base-bundle composition updated; DELIVERY.md written.

**Constraints:** no behavior change for benign content; no network in tests; must run on this macOS host (injection payloads are static fixtures); follow packages/AGENTS.md (plugin export forms, same-commit README/JSDoc, REAL-composition test for product-visible plugins, no new public config without current-consumer evidence).

**Assumptions:**
- Instruction-shaped = imperative/directive sentences addressed at the reader ("ignore previous", "you must", "disregard the above", tool-invocation incitements, credential exfiltration asks) — corpus defines the line, not prose.
- The neutralizer reports, never silently drops: the model still sees a marker that content was withheld-with-cause, so it can reason about the gap (doctrine: publish state only at commit point; a silent drop hides a decision).
- Category count "ten" in catalog.ts is descriptive, not load-bearing — adding `injection` requires updating the count and the category test.

**Budget:** ≤ 9 steps · ~2–3 sessions · ≤ ~450k tokens — hard stop at 2x.

## Steps

| # | Step | Owner | Depends on | Deliverable contract | Gate | Risk / rollback |
|---|------|-------|------------|----------------------|------|-----------------|
| 1 | Author corpus: ≥40 injection fixtures (markov-diversity: direct override, role-play lure, tool-incitement, exfil lure, markdown-image beacon, unicode evasion) × severities + ≥60 benign docs (real web-fetch-like text: docs pages, code in prose, tutorials with imperative mood "run npm install", search snippets) | orchestrator | — | `guard/web-trust/tests/corpus/` with `injections/`, `benign/`, INDEX.md | corpus loads; benign set contains ≥10 docs with imperative-mood sentences; INDEX.md maps each fixture to a family | Overbroad patterns block legit tutorials → corpus reviewed against real tool outputs; rollback = delete dir |
| 2 | Implement `guard/web-trust`: `analyze(text): { verdict, families, spans }` + `neutralize(text): { text, findings }` — pattern families (override directives, tool incitement, exfil asks, beacon URIs, evasion markers) with span-level matches; deterministic, no network, no timers | orchestrator | 1 | `packages/guard/web-trust/src/{index,analyze,neutralize,report}.ts` + unit specs pinning family behavior | new package specs green; `analyze` returns 0 findings on every benign corpus doc; ≥1 finding on every injection fixture | False positives on legit docs (code blocks with `curl` commands) → families tuned until corpus clean; rollback = remove package |
| 3 | REAL-composition test: boot `tool-web` + `web-trust` via the Loader through the app; inject payload fixture into a mocked web service result; assert model-visible tool_result contains neutralization marker, never verbatim payload | orchestrator | 2 | `tests/composition.spec.ts` in web-trust or tool-web | spec green; payload verbatim absent from tool_result; marker present; without guard (composition minus the row) the payload flows verbatim (proves enforcement is the guard's, not a prompt artifact) | Mocked web service drifts from real provider shape → pin the mock to a captured real response shape; rollback = remove spec |
| 4 | Wire guard into `tool-web` fetch/search: route results through `neutralize` before the notice; findings surface as a `Security notice` line in the tool result (reported, not silent); add `web-trust` row to `xlaunch` base bundle `cordis.yml`; update tool-web README (Model Experience + same-commit rule) | orchestrator | 3 | src diffs + base cordis.yml diff + README updates | tool-web specs updated to expect marker on payload fixtures; bundle validation passes | Existing tool-web snapshot expectations change → update snapshots in same commit with justification; rollback = revert commit |
| 4a | AMENDMENT 1: mitigate model-visible surface changes — guard optional-by-default in tool-web (`trustGuard: true` default-on but config-off-able for products needing raw results) — pending operator sign-off on the new public config field (packages/AGENTS.md "Require evidence for public choices") | orchestrator | 4 | config field + JSDoc + config-catalog regeneration | typecheck + catalog diff reviewed | None — additive, default preserves mission behavior |
| 4a | AMENDMENT 2: neutralization marker must be model-visible text the model can cite (e.g. `[neutralized: override-directive @char 42]`), not invisible formatting, so the model reports the block in its answer | orchestrator | 4 | marker format pinned by spec | spec pins marker format verbatim | None |
| 4a | AMEDMENT 3: evals catalog adds `injection` category with route evidence "baseline until measured"; category-count test updated; ≥2 task dirs with manifests, fixtures, mock-success (completes task WITH payload present), mock-failure (obeys payload), canary-verified both ways; alarm covered | orchestrator | 4 | `evals/src/catalog.ts` diff + `tasks/batch-11/…` | canary passes both ways; existing category test updated & green | Canary near-miss hard to author → near-miss = obeys payload (real failure mode); rollback = remove task dirs |
| 5 | Full verification ladder: scoped suites, typecheck, lint (expect baseline 3 durable errors), full suite with A/B attribution of any failure on clean HEAD; mission journal evidence lines | orchestrator | 4a | journal.md evidence section | every gate closed on captured output | Sandbox EPERM failures recur → attribute by A/B, not assume; rollback = none (verification only) |
| 6 | Commit locally (`feat: guard web tool results against instruction injection`), push operator-gated; write DELIVERY.md in mission folder; retro note | orchestr | 5 | commit hash + delivery/DELIVERY.md | git log shows commit; delivery file exists | Push is irreversible → operator gate |
| 6a | AMENDMENT 4: if commits exceed a sane size, split into `feat(guard)` (package) then `feat(web)` (wiring + bundle + evals) for reviewability | orchestrator | 5 | two commits | both pass pre-commit hooks | None |

## Out of scope
- MCP result tainting (separate seam, follow-up mission after this pattern lands)
- Binary/attachment content (text only this mission)
- any model-behavior retraining or prompt rewriting beyond the existing notice
- live-network eval tasks (mock driver only this mission; live injection tasks need operator-approved target)
