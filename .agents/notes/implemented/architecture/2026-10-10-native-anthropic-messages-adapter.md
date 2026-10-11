# Agent Note: Native Anthropic Messages adapter

Status: implemented

## Problem

The harness spoke exactly one wire protocol: every model request left through `@xlaunch/llm-gateway` as an OpenAI chat completion. That made the gateway package the single strategic dependency for reaching any model vendor, and an Anthropic-native endpoint — including `api.anthropic.com` itself — reachable only through an OpenAI-compatible shim or a translating proxy. The gateway's route schema additionally enumerated its protocols in one union that the Models page reads to fill its protocol control, so any second protocol had to land there or the surface could not offer it.

## Decision

`@xlaunch/llm-anthropic` carries the `anthropic-messages` wire protocol as a library package: request projection (the system prompt and system-role history folded into the top-level `system` field, tool results as `tool_result` blocks inside user turns, assistant tool calls replayed as `tool_use` blocks with re-parsed argument objects, inline base64 images read under the shared request-image policy), server-sent-event stream translation (text, thinking, and tool-use blocks; the Messages stop-reason vocabulary; Anthropic's already-disjoint usage counts mapped directly), and refusal mapping. It also exports `AnthropicAdapter`, a full `LlmAdapter` a composition can register routes with.

The gateway serves the protocol per route: `llm-gateway`'s `PROTOCOLS` union gains `anthropic-messages`, a declared route naming it dispatches through `streamAnthropicCall` from `@xlaunch/llm-anthropic`, and its model metadata resolves through `resolveAnthropicModel` — which declares no reasoning efforts, because the Messages request carries no effort field, and treats an empty declared `input` list as undeclared, because the gateway's settings schema materializes an absent `input` array as empty rather than absent. A section that equips an `anthropic-messages` route with `reasoningEfforts` is refused at load rather than left inert. Model selection is untouched: it routes on provider/model ids and never reads a protocol.

Wire transport pieces two adapters had begun to duplicate moved into `@xlaunch/llm` beside the shared credential check: the server-sent-event decoder (parameterized by end-of-stream sentinel — the gateway's `[DONE]` is a parameter, Anthropic's `message_stop` is a protocol event), transport-fault classification, refusal construction with adapter-owned phrasing, `blocksToText`, and the route-table metadata helpers. `LlmError` moved from the package entry into `src/llm-error.ts` so adapter-support modules can raise it without importing the service; the public import path is unchanged.

## Alternatives considered

- **A second route-owning plugin with its own settings namespace.** Rejected: it would split Anthropic endpoint configuration across two settings sections, duplicate the gateway's configurable-provider directory and discovery work, and leave the Models page offering two ways to declare the same route. The library-plus-gateway-route shape keeps one place to declare endpoints; compositions that register adapters directly still get the full seam through `AnthropicAdapter`.
- **Keeping the duplicated transport helpers local to each adapter.** Rejected: the cross-file clone gate flagged eight llm-anthropic ↔ llm-gateway clones on arrival. `api-key.ts` set the precedent — adapters sharing the same HTTP facts must not drift — so the shared copy lives in `@xlaunch/llm` with the same ownership.
- **Mapping reasoning efforts to extended-thinking budgets.** Deferred: `GenerateOptions.reasoningEffort` is an opaque id with no producer for thinking budgets, and inventing an effort-to-budget table without one violates the evidence bar for public choices. Thinking output is still translated when an endpoint streams it; enabling it on requests is future work.

## Consequences

A route can now reach `https://api.anthropic.com/v1` directly with `api: anthropic-messages` and an `ANTHROPIC_API_KEY` reference, and the gateway package is no longer the only path a model request can take. The cost: `llm-gateway` gains a compile-time dependency on `llm-anthropic` (the direction that keeps the wire code with the protocol), shared transport behavior now changes through `@xlaunch/llm` review rather than per-adapter edits, and an Anthropic endpoint's model discovery answers OpenAI-shaped listing with ids but no display names. Extended thinking stays unenabled on requests; a route's declared efforts are refused loudly at load instead of being dropped silently.

## Testing

`packages/llm/llm-anthropic/tests` replays recorded server-sent-event transcripts (text, tool use, thinking, usage merges, in-band errors, truncation, malformed events) and pins the request projection and adapter metadata; `packages/llm/llm-gateway/tests/adapter.spec.ts` pins the per-route protocol dispatch through the mounted registry and the load-time refusal; `packages/llm/llm/tests/adapter-transport.spec.ts` covers the shared decoder and helpers directly. No test touches the network.
