---
description: "The Xlaunch Gateway LLM adapter: registers the xlaunch route plus operator-declared OpenAI-compatible provider routes, resolves credentials per request, and maps Harness messages to the wire."
kind: "package-reference"
---

# @xlaunch/llm-gateway

## Summary

`xlaunch-llm-gateway` is the sole route-owning adapter behind the Xlaunch LLM seam. It registers the shipped `xlaunch` route — one Xlaunch Gateway address, one credential, one declared model list — plus one further route per entry under `providers` in `$XLAUNCH_HOME/settings.yaml`, each pointing at an endpoint the operator named themselves. Vendor choice, key rotation, quota accounting, and failover on the shipped route belong to the Gateway; on a declared route they belong to the operator. Every route declares the wire protocol it speaks — `openai-chat` by default, `anthropic-messages` for endpoints served through `@xlaunch/llm-anthropic`, `gemini` for endpoints served through `@xlaunch/llm-gemini` — and every route is re-resolved per operation, so a settings edit lands without a restart and no request observes a half-applied change.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount the adapter in a host composition beside `@xlaunch/llm`; it registers its routes into the LLM adapter registry at boot. Routes and models are declared, not discovered: write the `llm-gateway` section in `$XLAUNCH_HOME/settings.yaml` (shipped route at the section root, hand-declared routes under `providers`), or edit it through the Models page, which writes the same namespace. The generated [configuration catalog](../../../docs/config-catalog.md#xlaunchllm-gateway) is the exhaustive source for every accepted field and default.

-----

<a id="model-experience"></a>
## Model Experience

### Gateway route dispatch

#### What the model sees

The adapter changes no model-visible text: it forwards the Harness message, tool, and attachment content that `xlaunch-llm` assembled, mapping content blocks onto the `openai-chat` wire shape, and streams response chunks back into Harness events. Reasoning-effort spellings a model declares are passed through per model profile.

#### Token effect

None of the request's tokens are added or removed here; the assembled request reaches the endpoint verbatim up to wire encoding. Usage reported by the endpoint is carried back unchanged for metering.

#### KV Cache effect

Dispatch does not rewrite request prefixes, so an unchanged conversation prefix stays byte-stable across requests to the same route. Changing the route's `baseURL`, credential, or model id in settings directs later requests to a different endpoint or model and forfeits that provider's cache reuse; retry after a refused request reuses the prefix unless the retry policy changed it.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when this adapter is a poor fit. They are current package constraints, not a task backlog.

- **Three wire protocols** — routes speak `openai-chat`, the `anthropic-messages` protocol served through `@xlaunch/llm-anthropic`, or the `gemini` protocol served through `@xlaunch/llm-gemini`; other wire protocols are not implemented.
- **Declared model lists only** — a route serves exactly the models its settings entry declares; the adapter performs no dynamic model listing, per the [declared-provider-catalog decision](../../../.agents/notes/archived/architecture/2026-08-03-pi-ai-declared-provider-catalog.md).
- **Text and image input only** — a declared model's `input` accepts `text` and `image`; no other modality is mapped.
- **Declared-route operations are the operator's** — key rotation, quota, and failover on a hand-declared route are outside the adapter; it resolves the configured credential and posts the request.

<a id="dev-note"></a>
### Dev Note

**Runtime invariant:** No companion is published. Route resolution, refusal retry metadata, and wire mapping are exercised directly by behavior specs (`tests/refusal.spec.ts`); the adapter owns no durable package-local event stream.
