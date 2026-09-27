# Xlaunch documentation

Xlaunch (`xlaunch`) is an AI agent that runs on your own computer. Give it a job and it does the work: it reads and writes files, runs the shell, browses the web, hands parts of the job to other agents, and keeps working on a schedule while you are away. Every capability — the model adapter, the tool registry, the session log, the agent loop itself — is a Cordis plugin, so each is replaceable from configuration.

This page is the map. Each document describes its own subject and links the owning page for lower-level detail.

## Install and run

Xlaunch needs Node.js 22.19 or newer.

```sh
npm install -g @xlaunch/cli
xlaunch web
```

`xlaunch web` starts the Web UI at `http://127.0.0.1:3080` and opens it in your browser. On first run it asks for your Xlaunch Gateway address and key. The default model route is named `xlaunch`, points at `https://gateway.xlaunch.work/v1`, and authenticates with `XLAUNCH_API_KEY`; set `XLAUNCH_GATEWAY_URL` to reach a gateway you run yourself.

Every product is a `xlaunch --profile <name>` composition of the same plugin packages: `web` (the Web UI and its host server), `sdk` (the JSON-RPC runtime the TypeScript SDK client drives), `sdk-minimal` (a standalone reduced SDK composition), and `acp` (the automation-only Agent Client Protocol server).

Settings live in `~/.xlaunch/settings.yaml`, credentials such as `XLAUNCH_API_KEY` in `~/.xlaunch/.credentials.yaml` — never commit that file. Environment variables use the `XLAUNCH_` prefix and override file values.

## Use the product

- [Use the Web UI](user/guide/index.md) — connect a model route, choose a workspace, run a task.
- [Configure models](user/guide/providers.md) — provider routes, custom OpenAI-compatible endpoints, and the `auto` model selection.
- [Harden a deployment](security/hardening.md) — the controls, beside the [threat model](security/threat-model.md).

## Understand the architecture

Xlaunch is an all-plugin Cordis harness: plugins contribute services, typed events, and reversible effects to a shared context, and an agent preset is one composition file mounted for a single session. A running `xlaunch` is a plugin tree composed at boot from ordered layers — bundles, then profile, home, and `--patch` overlays.

- [Architecture](architecture.md) — the ordered map: composition, core packages, the turn flow, the session log, capability seams, and where new behavior goes. Read it before changing `packages/`.
- [Cordis primer](cordis-primer.md) — the framework under xlaunch: contexts, plugins, services, events, waterfalls.
- [Subsystems](subsystems/README.md) — one reference page per subsystem: type definitions, semantics, and the generated Cordis API.
- [Glossary](glossary.md) — the domain vocabulary.

Core packages that anchor the tree:

| Package | Owns | `ctx` key |
|---|---|---|
| `core/session` | The append-only `SessionEvent` log and in-memory store | `ctx.sessions` |
| `core/system-prompt` | Prompt-section and tool-schema assembly | `ctx.systemPrompt` |
| `core/tools` | The scoped tool registry and guarded execution pipeline | `ctx.tools` |
| `core/agent` | The `Agent` interface, live registry, and `agent/*` events | `ctx.agents` |
| `llm/llm` | Message and stream vocabulary plus the adapter seam | `ctx.llm` |

## Extend it

New behavior attaches to a documented extension point rather than the loop itself.

- [Extension cookbook](cookbook/extension-cookbook.md) — maps features to capabilities and indexes the step-by-step guides for [packages](cookbook/adding-a-package.md), [tools](cookbook/adding-a-tool.md), [LLM adapters](cookbook/adding-an-llm-adapter.md), and [settings cards](cookbook/adding-a-settings-card.md).
- [Develop a plugin](user/develop/basic/index.md) — the product-facing path.

## Develop xlaunch itself

```sh
git clone https://github.com/Northlatch-Labs-LLC/xlaunch-agent.git xlaunch
cd xlaunch
pnpm install
pnpm run build
pnpm xlaunch web
```

- [Development guide](development.md) — prerequisites, first-time setup, daily workflow, CI organization.
- [Harness engineering](harness-engineering.md) — the engineering contract: commands, conventions, secrets, vendoring.
- [Package groups](../packages/README.md) — the top-level map of `packages/<group>/<pkg>/`; every package is `@xlaunch/*` in exactly one group.
- [Testing policy](testing.md) — which gate owns which surface; `test:coverage`, not `test`, is the CI gate.

Checks a contributor runs most:

```sh
pnpm run typecheck
pnpm run test
pnpm run build
pnpm run doc-sync   # documentation gates
```

## Reference

- [Config catalog](config-catalog.md) — every generated configuration field.
- [Tool catalog](tool-catalog.md) — every model-facing tool.
- [Event map](event-producer-consumer.md) — every event's producers and consumers.
- [Persistence catalog](persistence-catalog.md) — durable stores and their schemas.
- [Module graph](module-graph.md) — the package dependency graph.

## Safety

Xlaunch is experimental software and moves fast; the agent can run commands on your computer. Read the [safety notice](../SAFETY.md) before running it, and see [SECURITY.md](../SECURITY.md) to report a security issue.
