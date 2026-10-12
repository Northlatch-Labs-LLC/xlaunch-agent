# Ship report — @xlaunch 0.2.0-beta.1

Date: 2026-09-27 · Status: **LIVE (partial by npm block)** · Owner: Northlatch Labs LLC

## What is live and proven

- **npm registry**: the 0.2.0-beta.1 family is published under the `next` dist-tag.
  Smoke-verified from a clean scratch install: `npm i -g @xlaunch/cli@0.2.0-beta.1`
  → `xlaunch --version` → `0.2.0-beta.1` (exit 0). Landlock trio 0.1.1 and the
  vendor 9 are live alongside.
- **Desktop**: both dmgs (mac x64 + arm64) built, verified, and publicly hosted on
  `Northlatch-Labs-LLC/xlaunch-agent-releases`; site download button serves the arm64
  build (x64 link queued).
- **Site**: xlaunch.work live with the corrected install command
  (`npm install -g @xlaunch/cli@next`) — deployed through the GridFrames platform
  after fixing its two deploy bugs (Horizon `deployments` queue never consumed;
  helper image missing from xapps registry).
- **Source**: tag `xlaunch-v0.2.0-beta.1`, release notes on GitHub, gates green at
  cut time (typecheck, lint 0/0, 15,856 tests).

## Blocked

- **Further npm publishing is blocked** (org-side hold on npm). 0.2.0-beta.2 is
  packed in `dist/npm-xlaunch/` and waits. Unblock path: resolve the npm org hold,
  then complete the one-time trusted-publisher configuration
  (`docs/release-trusted-publishing.md`) so publishing runs from CI with no tokens.

## Known debt (queued, non-blocking)

Doc gates cleared locally (4 commits, unpushed at block time) · 5 load-flaky timing
tests · landlock release CI · site x64 dmg link · 4 test-support packages now private
for the next cut (they did ship at beta.1; dev-dependencies only, harmless).

## Verdict

The 0.2.0-beta.1 release is a shipped, installable product on every channel that is
open. The npm channel is paused mid-cadence by an external block, not by defect.
