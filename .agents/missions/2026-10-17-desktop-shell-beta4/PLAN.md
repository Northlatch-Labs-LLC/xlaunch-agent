# Mission: desktop-shell-beta4

**Objective:** Ship the already-landed sidebar brand-row fix **plus a professional sweep of the Electron shell** — the gaps below are verified absent from `apps/desktop/src/main.ts` (grep exit 1 on every pattern: no single-instance lock, no quit guard, no zoom persistence, no window-state memory, no nativeTheme wiring) — as one release: `0.3.0-beta.4`.

**Operator:** you · **Value:** the Electron app is your daily driver; a second instance, an accidental Cmd+Q with a live session, and a window that forgets its position are weekly irritants a professional shell doesn't have.

**Success criteria:**
1. Shell hardening lands on the working tree with gates green (typecheck, `test:gui`, targeted e2e where applicable).
2. Booted Electron app passes the five-behavior smoke: second launch focuses the existing window; Cmd+Q with a live session asks first; zoom (Cmd/Ctrl +/-/0) persists across relaunch; window bounds + maximized state restore; dark titlebar follows system.
3. Traffic-light reserve values (78px / 26px) pixel-verified in the real frame, not jsdom.
4. Release train completes: tag `xlaunch-v0.3.0-beta.4`, draft releases on both repos with DMG + sha256, and the npm publish executed by you per FINAL LAW.
5. You approve the reusable "professional Electron release sweep" prompt before it's finalized.

**Constraints:** npm publish is the operator gate — FINAL LAW (single tarball, your terminal, no trusted publisher, no tokens, no granular packages). No Apple Developer account → signing/notarization out of scope. Existing release convention (dist tarballs force-committed, publish-order.txt, payload.mjs, public mirror) is the track.

**Assumptions:** (each a risk if wrong)
- `webContents.insertCSS` on `did-finish-load` survives in-app reloads (verify in step 3; if not, move to `did-navigate` or a webRequest-injected style).
- The dev-run electron boots cleanly on this machine (electron ^44 in devDependencies).
- Zoom persistence via `webPreferences.zoomFactor` + a saved value is enough (no per-domain memory needed).

**Budget:** ≤ 8 steps · ~4h wall-clock excluding your publish · hard stop at 2x.

## Steps

| # | Step | Owner | Depends | Deliverable contract | Gate | Risk / rollback |
|---|------|-------|---------|----------------------|------|-----------------|
| 1 | Shell hardening: `requestSingleInstanceLock` (second launch → focus existing), confirm-quit guard (`before-quit` → dialog when the harness child is live), zoom persistence (Cmd/Ctrl +/-/0 saved to userData, restored in webPreferences), `nativeTheme.themeSource = 'system'` | lead | — | Patched `apps/desktop/src/main.ts` | Typecheck clean; booted app shows all four behaviors | Single-file `git checkout`; no data touched |
| 2 | Window-state memory: bounds + maximized saved on move/resize (debounced) and close, restored on launch, JSON under `app.getPath('userData')`; first run = defaults | lead | 1 | `apps/desktop/src/window-state.ts` + wiring | Typecheck; relaunch restores position/size/maximized (manual, both states) | Revert commit; delete stray state JSON |
| 3 | Traffic-light verification in the real frame: boot the Electron app, screenshot via harness, tune 78px/26px if needed; confirm `insertCSS` survives reload | lead | 1 | Journal entry: screenshot evidence + final values | Visual: expanded brand clears lights, rail toggle below them | Adjust two numbers in `main.ts` |
| 4 | Coverage decision: REAL-composition desktop spec if Electron can be mocked without a hand-built suite; else documented decision in journal + the five behaviors pinned as a release-checklist item | lead | 1, 2 | Passing `apps/desktop/tests/*.spec.ts` OR journal note with reason | Spec green in isolation and in `test:gui`; or journal records why not | N/A (documentation path costs nothing) |
| 5 | Version train: `0.3.0-beta.4` across the workspace, client build env refreshed, build record + publish-order regenerated, full `pnpm run build` | lead | 1–4 | Version-bump diff; build record carries `XLAUNCH_CLIENT_VERSION=0.3.0-beta.4` | Build green; record digest check passes | `git revert` bump commit |
| 6 | Release artifacts: `release:pack` three families, DMG (mac x64+arm64) via payload.mjs + electron-builder, **draft** releases on Northlatch-Labs-LLC/xlaunch-agent and the public mirror with sha256 in notes | lead | 5 | Draft releases with DMG + tarballs; no tag published yet | `shasum -a 256` matches notes; drafts visible on both repos | Drafts deletable; nothing public until your GO |
| 7 | **Operator gates:** (a) you install + smoke-test the DMG — five behaviors + brand row — and say GO; (b) after GO, you run the FINAL-LAW publish (`cd /tmp/harness-bundle/package && npm pack && npm publish xlaunch-harness-0.3.0-beta.4.tgz --tag next --access public`); I verify npm + push the tags/releases live | **operator** (a, b) / lead (verify + publish GitHub) | 6 | GO in journal; npm dist-tag shows beta.4; tags live on both repos | `npm view @xlaunch/harness dist-tags`; releases no longer drafts | npm E404/EOTP → your known re-run loop (beta.3 precedent); GitHub tags deletable before mirror announcement |
| 8 | Ship prompt: write the reusable "professional Electron release sweep" prompt (hardening checklist, gates, release convention, operator gates) as `delivery/ship-prompt.md`; you approve the text | lead | 7 | Approved prompt artifact in mission folder | Your approval | Rewrite from your notes |

## Out of scope
- Code signing / notarization (no Apple Developer account).
- Auto-update infrastructure.
- Any web-UI feature work beyond the already-landed sidebar fix.
- Pre-existing unrelated test failures (win32-dialog spec, replay-fixture wave) — noted in journal, not fixed here.
