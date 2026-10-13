# 0.3.0-beta.2

## Added

- **Steering wheels**: MCP client mount with a managed `mcp-servers` plane and the MCP settings surface in the web workbench; settings views redact fail-closed — every key the schema does not declare is omitted from redacted views, while declared secrets stay preserved across all write paths.
- **Eval system** (`@xlaunch/evals`): 51-task internal golden suite across ten categories with declarative, whitelist-only checks; mock/live drivers behind one seam with evidence-catalog model routing; `xlaunch-evals canary|run|alarm|report` CLI; committed mock baseline (51/51) and a regression alarm proven to fire on degraded scorecards and stay quiet on baselines; nightly workflow with a hermetic lane, a gateway-credential live lane (`XLAUNCH_API_KEY`), and a PR canary gate.

## Fixed

- The web e2e lane is green: schedule tools returned to their opt-in overlay, the declared-reasoning gateway mount, pane/label contracts, and same-class stale goldens refreshed with justification.
- Live driver fails closed when a turn does not end completed; runner exits by execution success, not pass rate.

## Durable (W4 core, behind a flag-free seam)

- `@xlaunch/durable`: crash-safe append-only journal with torn-tail recovery, exactly-once admission, hard-ceiling budget ledger, and a step checkpointer — SIGKILL-chaos tested for zero lost work and zero duplicate side effects.

# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0-beta.1] - 2026-10-12

### Added

- Native Anthropic adapter (`@xlaunch/llm-anthropic`): SSE streaming, tool-use blocks, images, stop reasons, usage and refusal mapping — fixture-pinned wire contracts on the new shared adapter-transport seam.
- Native Gemini adapter (`@xlaunch/llm-gemini`): `generateContent` with `alt=sse`, content parts mapped to tool calls and back, and `thoughtSignature` carried through the seam and replayed Part-level per Google's generateContent schema (conformance-verified against the discovery document).
- Shared adapter transport in `@xlaunch/llm`: one SSE decoder, transport-failure classification, refusal construction and the `LlmError` taxonomy — every current and future wire adapter shares a single copy instead of forking its own.
- The gateway serves `anthropic-messages` and `gemini` routes: a route's protocol now selects the wire, and the Models-page route union gains both protocols.
- Tool-result media projects instead of dropping: the Anthropic `tool_result` carries images in its native content array; the Gemini `functionResponse` names the omission in its output text.

### Changed

- The gateway adapter delegates wire translation to the shared seam instead of carrying its own copy; its README documents the multi-protocol contract.
- Reasoning-effort declarations on routes whose protocol cannot honor them are refused at load instead of silently ignored.

### Fixed

- Images nested inside tool results are no longer silently dropped while the model is told an image is present.
- Node 26: the tool-subagent-control suite disposes test contexts before their session-lock file handles are GC-finalized, fixing `ERR_INVALID_STATE` under the full unit suite.
- The config catalog is regenerated from the generator (it had drifted and was hand-edited), and the Cordis API catalog covers the `StreamChunk` thoughtSignature field.
- Contended slow tests (the Oxlint fix-retry spawn and the 23-grammar lazy load) get realistic per-test budgets for full-suite fork contention.

## [Unreleased]

## [0.2.0-beta.2] - 2026-09-27

### Added

- Workflow subagent deployment: `agent()` accepts `tools` (an allow-list of tool names, or `{ allow, deny }`), `skills` (the same shape over the skill catalog), and `instructions` (per-child role instructions that shadow the deployment persona), so an orchestrator deploys exactly the capabilities each subagent needs — restricted skills leave the child's catalog and loader, and the scope survives cold resume.
- The workflow sandbox ships a `console` (every level narrates through the run log) and answers `require()` with a teaching error naming the hooks that are already in scope.
- `parallel()` accepts already-started promises alongside zero-argument functions, so the natural `parallel([agent(…), agent(…)])` shape runs instead of dying on a thunk-only contract.
- Workflow runs show a completed/total count and a thin progress bar in the run header, computed from member outcomes.
- A web search provider that is configured but unusable now names its reason in the selection error — for example, an empty `EXA_API_KEY` — instead of a bare verdict.

### Changed

- The workflow tool description teaches the exact script contract with a canonical example: plain top-level body ending in `return`, no `require()`/`import`, no `main()` wrapper.
- `agent()` accepts `reasoning_effort` (an adapter-owned reasoning-effort id, validated by the target model) and `opts.prompt` (a leading short title becomes the label).

### Fixed

- The workflow sandbox no longer dies on the shapes models naturally write: `console.log` narrates, `parallel` takes promises, `opts.prompt` and `reasoning_effort` are recognized, and every misuse now returns a teaching error instead of a raw `ReferenceError`.
- The npm publish step survives the registry's read lag: a landing is proven by npm's own exit instead of a read-back race, a duplicate-version rejection settles by polling the origin, and origin-busted state reads stop stale CDN answers from misreporting fresh landings as absent.
- The sidebar brand lockup aligns its wordmark with the fish mark when a version badge renders, and the workbench tool strip scrolls with a visible active indicator instead of clipping.

## [0.2.0-beta.1] - 2026-09-26

### Added

- Security documentation set: `SECURITY.md` at the repository root owns vulnerability reporting (security@northlatch.dev, response expectations, scope, supported versions), and `docs/security/` adds the threat model (`threat-model.md`), the operator hardening guide (`hardening.md`), and the audit-trail reference (`audit-trail.md`) with an index page tying them to [SAFETY.md](SAFETY.md); the README and the user documentation index link the new pages.
- Continuous integration: `.github/workflows/ci.yml` runs the typecheck/build/doc-gate verify lane and the unit-test lane on GitHub-hosted Ubuntu for pushes to `main` and pull requests, pinned to Node 22.19.0 and pnpm 11.7.0.
- Skills settings: a switch per skill, delete for the skills a person wrote themselves, and the agents-home directory choice, so the skill list is the person's own to govern.
- Tasks panel: sessions grouped by folder, ended sessions marked, and archive from the row.
- The desktop boot page shows the Xlaunch lockup while the harness starts.

### Changed

- The README's experimental-software notice points to `SECURITY.md` and the new threat-model and hardening guides, and the user documentation index links the hardening guide.
- A repository's skills reach the model only once the person allows the project: project skills are an explicit grant, not a silent default.
- Browser results frame what the page wrote as content, not as instructions to the agent.
- The desktop app ships the Node runtime the harness runs on, so a machine needs no Node install and the harness meets the release it was tested on.
- The desktop shell keeps its session in memory and starts its harness on a free port, so a terminal `xlaunch web` no longer blocks the app from starting.

### Fixed

- `cordis_inspect_query` declares its input as an object, matching what the protocol actually carries.

### Removed

- Browser use and computer use leave the core; they return as add-ons. Skill deletion doubles as the uninstall remote.

[Unreleased]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.2.0-beta.2...HEAD
[0.2.0-beta.2]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.2.0-beta.1...xlaunch-v0.2.0-beta.2
[0.2.0-beta.1]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/161acda7e3d5e13beb702f74e3124a55515d0fa1...xlaunch-v0.2.0-beta.1
