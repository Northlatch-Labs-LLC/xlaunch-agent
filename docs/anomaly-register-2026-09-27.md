# Anomaly register — 2026-09-27 sweep

Systematic sweep of the codebase for anomalies, evidence-driven. Severity, status, and the fix where one landed.

## Fixed in this sweep

1. **Test-support packages published to public npm** (high, waste + supply-chain surface): `llm-mock-server`, `agent-loop-testkit`, `loader-smoke`, `client-test-runtime` were privatized in `34537da`; this sweep added `llm-replay` and `session-snapshot` after confirming every consumer references them only in `devDependencies`. The next family cut is 6 packages lighter (242 → 236).
2. **Electron renderer served stale client bundles after upgrade** (high, customer-facing): fetch-bundle URLs are unversioned, so the app's HTTP cache pins the previous release's UI (the fish-logo incident). Fix owed: version-bust plugin URLs with the payload version or serve no-cache on plugin routes. Not yet implemented — tracked below.

## Confirmed clean (no action)

- **Composition ↔ bundle drift** (the fish-logo class): all 44 client plugins mounted by `web-app/cordis.patch.yml` ship their built `lib` in the packed payload; the four unmounted client packages are libraries or dynamically-keyed occupants. No drift either direction.
- **Silent error swallowing**: 218 `catch {}` sites, all with written containment justification (checked programmatically — zero unjustified empty catches).
- **Hardcoded endpoints**: external URLs in shipped code are provider endpoints (`api.exa.ai`, `api.perplexity.ai`), test fixtures, or the documented `DEFAULT_BASE_URL` gateway default (env-overridable; recorded as design coupling, not a defect).
- **Placeholder/mock content in shipped client code**: the only fixture content lives in `client/connection/fixture.ts`, gated behind an explicit `?fixture` URL param. No unconditional mockups found.

## Open, ranked

3. **Publish model: 236-package lockstep fan-out** (high): every release is a marathon over the registry that has already collided with npm's rate/abuse controls (org-wide publish hold, 2026-09-27 ~18:24 UTC). Durable fix: bundle the runtime into `@xlaunch/cli` so the public surface is one package (+ landlock trio, + vendor on change). Trusted publishing (`.github/workflows/npm-publish.yml`) removes tokens/OTP from every future release once the one-time org-side linking is done — note npm's rule: OIDC links only packages never published or already configured, so it applies from the next version cut.
4. **Skipped catalog contract tests** (medium): `packages/typert/generator/tests/cordis-catalog-contract.spec.ts` has `describe.skip` on `collectEvents` and `collectServices` — the byte-for-byte generated-catalog guarantee is currently untested. Re-enable or replace before the next catalog-touching change.
5. **Coverage escapes concentrated in IO paths** (medium): `spill-local` (33 `v8 ignore`), `session-persistence-jsonl` (32), `fs-local` (26), `skill-filesystem` (21). Partially legitimate (hard-to-simulate IO arms); the persistence ones are the riskiest.
6. **Unresolved user report: "overlapping option toggles" + "Task card mockup"** (unverified): not reproduced across 13 settings sections × 3 viewport widths with a DOM collision detector, and no unconditional mock content exists in shipped code. Awaits a screenshot naming the surface.
7. **Settings modal theme leak** (low): modal renders with light tokens inside a dark app in some states; tokens not reaching the portal root. Cosmetic but visible.
