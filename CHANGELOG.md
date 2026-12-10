# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0-beta.6] - 2026-12-10

The self-owned-trust release (`main-release`, `1e10cb07`): signs all release payloads with `minisign 2.x` (`SLH-DSA`, Key ID `83A4AE69D2D44192`), expands cross-platform CI execution to Windows and macOS, and enforces an upward-only coverage ratchet.

### Added
- `.coverage-ratchet.json` (`95.3%` statements, `94.6%` branches, `93.1%` functions, `96.0%` lines) to prevent coverage regressions in `vitest.config.ts`.
- Observational Windows and macOS unit CI lane (`windows-measure`) running the full unit inventory off Linux.

### Changed / Fixed
- Stamped workspace packages at `0.3.0-beta.6` and published the bundled CLI via `@xlaunch/harness@0.3.0-beta.6`.
- Fixed cross-platform fixture path handling (`node:path`), Windows/case-insensitive sensitive-read fencing in `fs-sandbox`, deadline start-race classification in `executors`, Koffi mock argument forwarding in `lease-spec`, and host-aware picker scope fencing in `windows-singles`.
- Published 22 `minisign 2.x`-signed release assets (Apple Silicon & Intel macOS `.dmg`/`.zip`, 6 native CLI binaries across macOS/Linux/Windows, and bundled tarball) on `xlaunch-agent-releases` and wired `xlaunch.work/download`.

## [0.3.0-beta.5] - 2026-12-07

A security and reliability release: remediates all 36 workspace advisories across Electron, tar, dompurify, follow-redirects, ws, glob, and minimatch, and fixes Linux systemd-scope termination semantics, static analysis gates, and eval fixtures before cutting beta.5.

### Added
- fs-sandbox: sensitive-read fence refusing credential-shaped targets in every mode except danger-full-access (`FS_SANDBOX_DENIED`; `XLAUNCH_REDACT_SENSITIVE_READS=0` opts out).
- session-telemetry: `secretShapeRule`, a ready-made record-waterfall rule masking credential-shaped substrings. Xlaunch ships no telemetry backend and mounts no rules by design (doctrine: no collection code paths); a deployment that adds a backend mounts the rule explicitly.
- spend-guard: optional `aggregateCeilingTokens` across every session in the process.
- CI: dependency and static security gate (pnpm audit at high; weekly CodeQL).
- Memory: `write` requires an `evidence` argument (enforced in the executor; the evidence is stored at the top of the entry); `delete` action removes an entry; the UI card renders writes as `edit` and deletes as `delete` (previously every action rendered as a read).

### Security
- Dependency audit 36 → 0 (`pnpm audit` across prod and dev workspace graphs). Updated direct manifests (`electron` ≥44.9.1, `ws` ≥8.23.0, `vite` ≥6.4.4, `@modelcontextprotocol/sdk` ≥1.32.0, `undici` ≥8.12.2, `compression` ≥1.8.2) and workspace floors (`dompurify` ≥3.5.0, `tar` ≥8.0.2, `follow-redirects` ≥1.16.2, `glob` ≥14.0.6, `minimatch` ≥11.0.8) alongside the earlier beta.4/pre-release fixes.
- CI `security-gate.yml`: enforces zero findings on both `--prod` and full workspace `pnpm audit` at `--audit-level=low`, and runs CodeQL SARIF analysis fail-closed on private repositories (`upload: never` + local SARIF severity gate); eliminated all 23 full-repository CodeQL findings (`js/polynomial-redos`, `js/stack-trace-exposure`, `js/bad-code-sanitization`) -> 0 blocking findings.

### Fixed
- Desktop shell: only http(s) off-origin URLs reach the OS browser; off-origin top-level navigation is denied; the launch token is redacted in echoed output.
- subprocess: the abort listener is retired at spawn settlement (no SIGTERM to a recycled pid's process group).
- webhook-github: replay dedup on (source, deliveryId); replays answer 202 without dispatch.
- session-persistence: live-event buffer bounded at 10,000 (oldest dropped, loss logged) and paused drains retry every 5 s.
- jobs: terminal records reaped after `terminalRetentionMs` (default 1 h; undelivered kept).
- llm-retry: over-cap Retry-After honored up to 60x maxDelayMs in always mode; zstd header probe capped at 8 MB.
- Memory index: hand-written header and foreign lines in MEMORY.md survive a model write (the README and JSDoc always promised this; the code did not).
- License gate asserts UNLICENSED (259 packages; was asserting MIT and failing with 258); root package.json declares UNLICENSED.
- Test infrastructure: `import.meta.resolve` works under the vitest module runner (`importMetaResolvePlugin`), unblocking ~170 load failures across 7 packages.
- subprocess-local: removed outcome-signal mutation on clean cooperative exits (`exitCode: 0, signal: null`), settled caller-initiated pre-bootstrap `systemd-run --scope` cancellations as `{ exitCode: null, signal: 'SIGTERM' | 'SIGKILL' }`, guarded negative-PID group kills when `pid` is undefined or non-positive, and cached Linux native capability probes at module scope across runtimes.
- evals & `.gitignore`: scoped `lib/` and `.env` ignore patterns so eval fixture trees are tracked and restored all 8 missing `batch-1`, `batch-6`, and `batch-8` fixtures (`53/53` canary and mock suite).
- tsconfig: removed duplicate `@xlaunch/client-ui-shadcn` alias entry from `tsconfig.base.json`.
- CHANGELOG: the beta.2 entry sat above the title and is now a proper entry; beta.3 and beta.4 were never documented and are added below.

## [0.3.0-beta.4] - 2026-10-19

### Added
- Arena: staged subagent competition (model, host controller, workbench tab), with a professional pass adding real cancellation, stop-remote, and an untrusted-content boundary.
- Desktop shell hardening: single instance, session-aware quit guard, persistent zoom, window-state memory, native menu, system-titlebar theme.
- ui-layout projects any-session-running onto a data-app-busy contract.

### Changed
- LICENSE: Xlaunch is relicensed from MIT to proprietary (all rights reserved, Northlatch Labs LLC). 258 first-party package manifests declare UNLICENSED; the 9 vendored Cordis packages under vendor/ remain MIT; Landlock stays BSD-3-Clause. Already-published versions keep their MIT grant permanently.
- Dependency audit remediated pnpm audit from 96 findings to 1; Node pinned to 22.23.3; security floors added in pnpm-workspace.yaml overrides.

### Fixed
- Sidebar version badge shows version only; the traffic-light band is reserved.
- Arena: start match from the real session id; scrollable roster cards; client namespace wired; 27 oxlint errors resolved so main-release lints clean.

## [0.3.0-beta.3] - 2026-10-17

### Added
- Workspace map tool (`repo_map`) and plan → fan-out → merge coordinator guidance beside every delegation tool.
- Persistent workspace memory plus delegation-timing guidance.
- `/cost` command: session token accounting from the shared fold.
- spend-guard: a hard per-session token ceiling wired to durable spend.
- Prompt-cache breakpoints on anthropic-messages routes and per-session cache keys; `cachePolicy` through gateway settings; prompt-cache hit-ratio telemetry.
- Evals: token accounting per task and a token-budget regression gate.
- Prefix-stability lint as a CI gate.

### Changed
- `@xlaunch/durable` is publishable (was private, which produced an uninstallable spend-guard tarball); payload Landlock platform packages ride as optional.

### Fixed
- Sidebar shows the live brand word; the turn status says Thinking.

## [0.3.0-beta.2] - 2026-10-13

### Added

- **Steering wheels**: MCP client mount with a managed `mcp-servers` plane and the MCP settings surface in the web workbench; settings views redact fail-closed — every key the schema does not declare is omitted from redacted views, while declared secrets stay preserved across all write paths.
- **Eval system** (`@xlaunch/evals`): 51-task internal golden suite across ten categories with declarative, whitelist-only checks; mock/live drivers behind one seam with evidence-catalog model routing; `xlaunch-evals canary|run|alarm|report` CLI; committed mock baseline (51/51) and a regression alarm proven to fire on degraded scorecards and stay quiet on baselines; nightly workflow with a hermetic lane, a gateway-credential live lane (`XLAUNCH_API_KEY`), and a PR canary gate.

### Fixed

- The web e2e lane is green: schedule tools returned to their opt-in overlay, the declared-reasoning gateway mount, pane/label contracts, and same-class stale goldens refreshed with justification.
- Live driver fails closed when a turn does not end completed; runner exits by execution success, not pass rate.

### Durable (W4 core, behind a flag-free seam)

- `@xlaunch/durable`: crash-safe append-only journal with torn-tail recovery, exactly-once admission, hard-ceiling budget ledger, and a step checkpointer — SIGKILL-chaos tested for zero lost work and zero duplicate side effects.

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

[Unreleased]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.3.0-beta.4...HEAD
[0.3.0-beta.4]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.3.0-beta.3...xlaunch-v0.3.0-beta.4
[0.3.0-beta.3]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.3.0-beta.2...xlaunch-v0.3.0-beta.3
[0.3.0-beta.2]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.3.0-beta.1...xlaunch-v0.3.0-beta.2
[0.3.0-beta.1]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.2.0-beta.2...xlaunch-v0.3.0-beta.1
[0.2.0-beta.2]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.2.0-beta.1...xlaunch-v0.2.0-beta.2
[0.2.0-beta.1]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/161acda7e3d5e13beb702f74e3124a55515d0fa1...xlaunch-v0.2.0-beta.1
