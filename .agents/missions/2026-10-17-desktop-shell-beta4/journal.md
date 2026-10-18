# Journal — desktop-shell-beta4

## 2026-10-17 20:06 PDT — Mission opened

- Pre-verified from code before planning (grep, not assumption): `apps/desktop/src/main.ts` (195 lines) has NO single-instance lock, NO quit guard, NO zoom persistence, NO window-state memory, NO nativeTheme wiring. Electron ^44.4.2, electron-builder ^26.15.3. `identity: null` — unsigned by design (no Apple Developer account).
- Sidebar brand-row fix already landed earlier this session (badge version-only + tooltip; CSS vars for traffic-light reserve; desktop insertCSS 78px/26px) — sidebar CSS/TSX side shipped to working tree; desktop insertCSS is in `main.ts` already. Tests green: ui-sidebar 18/18, typecheck, built-boot e2e 2/2.
- Plan approved shape: 8 steps, budget ≤4h lead-side. npm publish reserved to operator (FINAL LAW).
- Known unrelated failures to leave alone: win32-dialog spec (`import.meta.resolve`), test:web replay-fixture wave (fixture RPC endpoint unavailable).

## 2026-10-17 20:30 PDT — Steps 1–2 landed, gates green

- Operator decisions recorded: quit guard = live sessions only; second launch = focus existing window.
- Landed in `apps/desktop/src/main.ts`: single-instance lock (+second-instance focus/restore), quit guard (before-quit → probe `data-app-busy` → confirm dialog only when a session runs; idle quit instant), zoom persistence (menu accelerators Cmd/Ctrl +/-/0, zoom-changed pinch route, clamped 0.5–2, persisted in shell-preferences.json, restored via webPreferences.zoomFactor), nativeTheme.themeSource='system', minimal native menu (app/edit/view-zoom/window — restores system copy/paste shortcuts on macOS), window bounds+maximized memory (debounced 500ms persist, restore on launch).
- Web side: `DocumentTitle` now also writes `<html data-app-busy>` (any `SessionSummary.running` via `useSessions` over `s.ids`); the shell reads it via `executeJavaScript` at quit time — one first-party attribute is the whole web↔shell contract. First attempt used manager's `activityRows` which is not on `SessionListState`; corrected to `byId[id].running`.
- Gates: typecheck clean; ui-layout 69/69; test:gui 4278 passed / 1 known pre-existing fail (win32-dialog, untouched).
- Operator npm-state question answered with live registry reads: cli stale at beta.2-era next tag, client packages at beta.1/beta.2 era, harness bundle beta.3 current. Clarified: DMG payload is vendored at build (npm state does not affect the app's freshness); the operator's beta.2 web instance is a separate harness process (sessions don't cross processes).

**Status:** Steps 1–2 complete. Next: step 3 (traffic-light pixel verify in real frame) happens inside the DMG smoke at step 7; steps 5–6 (version train, pack+DMG) awaiting operator GO — operator also deciding whether client packages ride the beta.4 publish.
