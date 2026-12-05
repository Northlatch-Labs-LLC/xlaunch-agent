> **HISTORICAL — superseded 2026-10-17.** This runbook describes the trusted-publisher (OIDC) and granular publish path. It is NOT the sanctioned release path and must not be followed or automated. The operator's standing decision (commits `ec12e29`, `e3a0813`; `.xlaunch/memory/entries/npm-release-convention.md`): the **only** npm publish is the single `@xlaunch/harness` tarball, built by hand and published from the operator's own terminal with browser 2FA — no automation tokens, no trusted publisher, no granular packages. Every registry write is an explicit per-action operator approval. `.github/workflows/npm-publish.yml` is likewise historical. Retained for the incident record only.

# Trusted publishing (OIDC) — npm release runbook

The EOTP publish loop (open the browser URL, re-run until 242 members land) is the stopgap. This is the durable replacement: GitHub Actions trusted publishing, where npmjs.org authenticates the workflow run itself. No npm tokens exist to leak, and 2FA-on-write never engages because nothing interactive runs.

## One-time org-side setup (owner, npmjs.com)

1. Sign in to npmjs.com as the org owner of `@xlaunch`.
2. For each package (or once via the org's trusted-publisher settings if your npm plan exposes org-level configuration): Settings → Trusted Publisher → add
   - Repository: `Northlatch-Labs-LLC/xlaunch-agent`
   - Workflow: `.github/workflows/npm-publish.yml` (file name as committed)
   - Environment: leave empty (this workflow uses none)
3. The `@xlaunch/node-addon-landlock-run*` trio publishes through `native/landlock-run` tooling on release hosts; add a trusted publisher for it only if that tooling moves into Actions (tracked separately).

Note: npm restricts trusted publishers to packages that have **never been published** OR already-configured ones; for the in-flight 0.2.0-beta.1 family the EOTP loop finishes the job. Trusted publishing carries every release from the next cut onward.

## Per release

1. Cut and verify as usual (`release:xlaunch`, gates green, `release:pack`).
2. Dispatch: Actions → "npm publish (trusted publishing)" → Run workflow → choose family (`xlaunch` | `vendor`) and the packed directory.
3. The workflow runs the same `scripts/release/publish.ts` (resume-safe, dist-tag aware, integrity-checked skips), so an interrupted dispatch is re-dispatched, not restarted from zero.

## Failure modes

- `403 ... not configured as a trusted publisher` → the org-side step is missing for that package; add it, re-dispatch.
- Version already present with same integrity → the script skips it; this is the intended resume behavior, not an error.
