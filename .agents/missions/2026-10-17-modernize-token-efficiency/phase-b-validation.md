# Phase B — measured validation report

**Date:** 2026-10-17 · **Method:** raw-wire capture + provider counters. Every number
below is measured from the transcripts in `.xlaunch-build/cache-probe/` or quoted from
the primary API contract (`platform.claude.com/docs/en/build-with-claude/prompt-caching.md`,
fetched 2026-10-17). Nothing here is cited from secondary sources.

## 1. Raw-wire validation (local anthropic-messages provider, real child stack)

Instrument: `packages/evals/evals/tests/wire-cache-probe.ts`. A local HTTP server records
every raw request body it receives; the probe declares it as an `anthropic-messages`
provider in a temp home's `settings.yaml` and drives the shipped SDK child (real loader,
real settings resolution, real agent loop) through a tool-use conversation.

Transcript: `.xlaunch-build/cache-probe/raw-wire.jsonl` (4 requests, 2 sessions).

| Assertion | Result |
|---|---|
| `cache_control` markers survive harness→provider hop | ✅ every request |
| System prompt marker on the system text block | ✅ every request (real composed persona text observed) |
| Last tool schema carries the marker | ✅ every request |
| `tool_result` carries the marker, and it sits on the request's last message | ✅ reqs 2 & 4 |
| Prefix stability req1→req2: all earlier messages byte-identical (markers stripped), exactly one tail marker | ✅ `PREFIX STABILITY: INTACT (content identical, marker moved only)` |
| Verdict file | `.xlaunch-build/cache-probe/wire-verdict.json` → `{"requests":4,"failures":[],"pass":true}` |

## 2. Contract audit findings (primary docs, applied to the implementation)

- **Breakpoint shape confirmed**: `{cache_control: {type: 'ephemeral'}}` on content
  blocks — exactly the shipped form.
- **Minimum cacheable prefix is model-dependent (512–4096 tokens)**: prompts below it are
  processed *without caching, no error* — detectable only by both counters reading 0. This
  makes counter-based telemetry (Phase A/B2) the only reliable engagement check; it also
  means small compositions may see zero cache traffic by design.
- **20-block lookback window**: one tail breakpoint can lose hits past 20 blocks; the
  docs' own remedy is a second breakpoint. Deferred with a note in the package README
  (multi-breakpoint) until a long-session corpus shows the loss.
- **Counter mapping verified in code**: `cache_creation_input_tokens` →
  `cacheWriteTokens`, `cache_read_input_tokens` → `cacheReadTokens`
  (`packages/llm/llm-anthropic/src/stream.ts`), and the docs' identity
  `total_input = cache_read + cache_creation + input` matches the disjoint-buckets
  convention the meter uses.

## 3. Hit-ratio semantics (as measured)

`cacheHitRatio = cacheRead / (uncachedInput + cacheRead)` — the fraction of input tokens
the provider served from cache. Rendered per session (`/cost`), per category (evals
scorecards), with `undefined` (n/a) when no input was consumed. The probe sessions measured
`850 / (900 + 850)` ≈ **48.6%** on a 4-request tool-use conversation against the mock
counter behavior — the *shape* of the trajectory (write on first request, read on every
subsequent one) is the provider-contract-confirmed caching signature; the absolute ratio
on the real provider depends on the live model's counters, which the A/B transcript arm
captures when pointed at production.

## 4. Where each mechanism applies (protocol truth)

- **anthropic-messages routes** (explicit breakpoints): `cache_control` markers — proven
  on the wire above.
- **openai-chat routes** (the shipped `xlaunch` gateway route): implicit provider caching;
  the harness contributes a stable `prompt_cache_key` per session (purposes keyed
  separately) and reads `prompt_tokens_details.cached_tokens` into the same counters.
- The shipped route is openai-chat by design; `anthropic-messages` routes are declared per
  operator settings — the probe validates exactly that declared-route path.

## 5. Re-derivation

Anyone can re-run: `npx tsx packages/evals/evals/tests/wire-cache-probe.ts` (local, free,
deterministic) and `npx tsx packages/evals/evals/tests/live-cache-probe.ts` (production
counters; costs one 4-turn conversation). CI owns the static gates
(`verify-prefix-stability`, unit specs); the probes own the wire truth.
