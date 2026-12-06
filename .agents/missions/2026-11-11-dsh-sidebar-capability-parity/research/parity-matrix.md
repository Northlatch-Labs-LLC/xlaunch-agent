# Parity Matrix: DSH × Xlaunch Capability Classification

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 5 of 10
**Status:** in progress

This matrix classifies every DSH capability as `parity`, `partial`, `gap`, or `xlaunch-superior` — with the Xlaunch implementation path named for every non-parity row.

---

## Legend

| Classification | Meaning |
|---|---|
| `parity` | Xlaunch already implements this capability at feature parity |
| `partial` | Xlaunch has a partial implementation; a named function is needed to reach parity |
| `gap` | Xlaunch does not implement this capability — a complete function must be added |
| `xlaunch-superior` | Xlaunch's implementation exceeds DSH's — must be preserved in the release contract |

---

## 1. Left Column Shell (`dsh-client-ui-sidebar`)

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 1.1 | `sidebar.toggle.badge` — badge inside collapsed expand button | `partial` | Wire `useCopyFeedback(buildVersion)` + `Toast` into badge (4 lines in `SidebarRoot.tsx` + 1 locale key). Face keeps `shortVersion`; copy target is full `buildVersion` (version + commit + dirty). |
| 1.2 | `sidebar.brand.mark` — brand mark in expanded row and collapsed rail | `parity` | Already implemented at `packages/client/ui-sidebar/src/client/contract/slots.ts:23` |
| 1.3 | `sidebar.brand.name` — brand name beside the mark | `parity` | Already implemented at `packages/client/ui-sidebar/src/client/contract/slots.ts:28` |
| 1.4 | `sidebar.panellist` — global panel icon rows | `gap` | Add list slot `sidebar.panellist` to `ui-sidebar` contract; implement panel launcher row with `PanelPins` and `FIXED_PANEL_ID = "plugins"` |
| 1.5 | `sidebar.panellist.actions` — More menu rows | `gap` | Add list slot `sidebar.panellist.actions`; visibility data-driven off registrations of `sidebar.panellist` |
| 1.6 | `sidebar.workspaces` — section header, search, grouped/flat session list | `parity` | Already implemented at `packages/client/ui-sidebar/src/client/contract/slots.ts:35` |
| 1.7 | `sidebar.settings` — settings seat at the foot | `parity` | Already implemented at `packages/client/ui-sidebar/src/client/contract/slots.ts:48` |
| 1.8 | `sidebar.footer.action` — optional actions beside Settings | `parity` | Already implemented at `packages/client/ui-sidebar/src/client/contract/slots.ts:53` |

---

## 2. Frame (`dsh-client-ui-layout`)

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 2.1 | `sidebar` — whole left column occupied by ui-sidebar | `parity` | Already implemented at `packages/client/ui-layout/src/client/index.ts:52` |
| 2.2 | `main` — keyed central panel; `conversation` reserved | `partial` | Add keyed `main` slot to `ui-layout`; implement `selectPanel(id)` and `panelInfo` |
| 2.3 | `rightbar` — right column occupant | `gap` | Add `rightbar` single/root slot to `ui-layout`; implement per-session tab navigation with captured-target staleness |
| 2.4 | `shell.bottom` — full-width bottom band | `gap` | Add `shell.bottom` single/root slot; implement bottom content band |
| 2.5 | `shell.leading` — window-chrome seat at top-left; publishes `--dsh-frame-leading-clearance` | `gap` | Add `shell.leading` single/root slot; implement leading clearance CSS variable |
| 2.6 | `shell.overlay` — frame-wide floating layer | `parity` | Already implemented at `packages/client/ui-layout/src/client/index.ts:92` |
| 2.7 | `ctx.layout.openRightbar(track, fullscreen)` — separate track and presentation facts | `gap` | Implement `openRightbar` and `closeRightbar` in `ILayout` interface |
| 2.8 | `ctx.layout.selectPanel(id)` — select keyed main panel | `gap` | Implement panel selection with keyed ids and conversation reservation |
| 2.9 | `ctx.layout.panelInfo` — active panel id | `gap` | Implement panel info observable |
| 2.10 | `ctx.layout.beginNavigation()` — abort prior pending navigation | `gap` | Implement navigation begin/abort |
| 2.11 | Geometry: `SIDEBAR_DRAWER_BREAKPOINT = 768` — below 768px overlay drawer, no rail | `gap` | Add drawer breakpoint constant and implement overlay drawer mode below 768px |

---

## 3. Right Sidebar (`dsh-client-ui-sidebar-right`)

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 3.1 | `ctx.sidebarRight` — per-session tab navigation with captured-target staleness checks | `gap` | Implement `ISidebarRight` interface with tab navigation, `openTab`, `closeTab`, `focus`, `isTargetCurrent`, `splitBlock`, `toggleExpanded` |
| 3.2 | `ctx.sidebarRightTabs` — two-stage type registry with priority bands, glob matching, extension-over-builtin | `gap` | Implement two-stage registry: `SidebarRightTabPriority` (`extension\|builtin\|fallback`), `SidebarRightGuideEntry`, `claim`, `subscribe` |
| 3.3 | Four first-class tab providers: files, browser, terminal, document preview | `gap` | Port DSH's `files`, `browser`, `terminal`, `documentpreview` packages; implement `FILES_KIND`, `BROWSER_KIND`, `TERMINAL_KIND`, `DOCUMENTPREVIEW_KIND` |
| 3.4 | `sidebar.right.pane.tab` — keyed tab body under a `kind` | `gap` | Add keyed tab body slot; implement per-pane tree preservation across tab switches |
| 3.5 | `sidebar.right.tab.guide` — the guide page body (empty-state launcher) | `partial` | Implement guide page as empty-state surface; `defaultSeed` + `pageAddress` |
| 3.6 | `sidebar.right.tab.menu.item` — tab menu with dismiss | `partial` | Implement tab menu with entries and dismiss action |
| 3.7 | `sidebar.right.guide.actions` — guide action entries (open, pinned change, dismiss) | `gap` | Implement guide action entries with `onOpen`, `onPinnedChange`, `onDismiss` |
| 3.8 | `sidebar.right.tab.guide.entry` — keyed guide entry (id, kind, title, description) | `gap` | Implement keyed guide entries |

---

## 4. Docking Engine (`dsh-client-ui-dockkit`)

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 4.1 | Branded ids: `PaneId`, `SplitId`, `NodeId`, `TabId` | `gap` | Implement branded id types; ensure pane/split/tab ids never overlap |
| 4.2 | Normalized recursive split tree model: `nodes`, `tabs`, `rootId`, `floats`, `activePaneId`, `expanded`, `mode` | `gap` | Implement `LayoutState` with split tree; `applyOp` + `replay` pure functions |
| 4.3 | `applyOp(state, op)` — pure function returning next state + undo ops | `gap` | Implement pure `applyOp` with inverse operations |
| 4.4 | `replay(state, ops)` — replay same ops over same initial state | `gap` | Implement `replay` pure function |
| 4.5 | Split / float / dock operations with undo/redo | `gap` | Implement `split`, `float`, `dock`, `undo`, `redo` |
| 4.6 | `splitBlock(target)` — explains why split unavailable: `stale\|collapsed\|float\|empty\|budget\|width` | `gap` | Implement `splitBlock` with all six reason categories |
| 4.7 | Width limits: 280px-960px; conversation never < 400px | `partial` | Implement width constraints; when min squeezes conversation below 400px, float over instead |
| 4.8 | Narrow window float-over behavior | `gap` | When minimum width would squeeze conversation below 400px, dock floats over conversation |

---

## 5. Adjacent Packages

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 5.1 | `dsh-client-ui-plugin-manager` — plugins main panel (9 slots) | `gap` | Add plugin manager package with `plugins.item`, `plugins.tab`, `plugins.add.actions`, etc. |
| 5.2 | `dsh-client-ui-context-menu` — context menu surface | `gap` | Add context menu surface with `contextMenu.content`, `contextMenu.icon` |
| 5.3 | `dsh-client-ui-shortcuts` — keyboard-command catalog | `gap` | Add shortcut catalog integration |
| 5.4 | `dsh-client-ui-entry-customization` — launcher ordering / entry customization | `gap` | Implement `entryPins` backing + `sidebar.panellist.actions` customization |
| 5.5 | `dsh-client-ui-subagent` — sidebar chat conversation | `partial` | Xlaunch already has `ui-subagent`; verify conversation slot parity |
| 5.6 | `dsh-client-ui-workspace` — workspace/session browser | `partial` | Xlaunch already has `ui-workspace` with `sidebar.workspaces` and `sidebar.workspaces.directoryFlow` |
| 5.7 | `dsh-client-ui-settings` — settings launcher + section icons | `partial` | Xlaunch has `ui-settings-general` registering `sidebar.settings`; add `settings.section.icon` |
| 5.8 | `dsh-client-ui-settings-models` — model sign-in | `gap` | Add models sign-in surface |

---

## 6. Version Badge

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 6.1 | Full `version[-commit][-dirty]` string on badge | `partial` | Wire `useCopyFeedback(buildVersion)` + `Toast`; copy target is full build version; face may keep short version |
| 6.2 | Click-to-copy with "Version copied" toast confirmation | `partial` | Same fix as 6.1 — existing `writeClipboard` + `useCopyFeedback` + `Toast` primitives |

---

## 7. Geometry

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 7.1 | Right-column ratio geometry: 45% default, 70% max, 300px floor | `gap` | Replace fixed-pixel clamps with ratio-based clamping: `RIGHTBAR_DEFAULT_RATIO = 0.45`, `RIGHTBAR_MAX_RATIO = 0.7`, `RIGHTBAR_MIN = 300` |
| 7.2 | Center floor: 400px (vs Xlaunch's 640px) | `xlaunch-superior` | Keep Xlaunch's 640px center floor — it is stricter/better; document as divergence |
| 7.3 | Sidebar never folds under right-column pressure (DSH) vs Xlaunch rail fold | `xlaunch-superior` | Keep Xlaunch's sidebar fold behavior — documented as intentional divergence, not a gap |
| 7.4 | Mobile drawer mode: `<768px` overlay drawer, no rail | `gap` | Add `SIDEBAR_DRAWER_BREAKPOINT = 768`; implement overlay drawer below breakpoint |

---

## 8. Security & Containment

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 8.1 | Route trust fence (Host-header, same as `/api`) | `gap` | Port the Host-header trust fence into Xlaunch's file/preview routes |
| 8.2 | Write atomicity (`fs.write` atomic) | `gap` | Ensure `fs.write` operations are atomic |
| 8.3 | Workspace containment on fs routes (contain to session workspace) | `gap` | Implement workspace containment — DO NOT inherit DSH's defect of no containment since v0.23.0 |
| 8.4 | Draft confirmation before close/delete/refresh | `gap` | Implement unsaved-draft confirmation + external-modification rejection |
| 8.5 | Git safety rules (`core.fsmonitor=false`, `--no-ext-diff --no-textconv`, filter suppression) | `gap` | Port verbatim from advanced-sidebar README |
| 8.6 | Unsaved drafts confirmed + external modification rejected | `gap` | Port from better-sidebar README |
| 8.7 | Mobile: bottom-panel tabs merge into right drawer on <768px | `gap` | Implement mobile merge behavior |
| 8.8 | Read-only format suppression (`filter.<driver>.clean/process` off for read-only) | `gap` | Port filter suppression for read-only commands |

---

## 9. Terminal & Preview

| # | DSH Capability | Classification | Xlaunch Implementation Path / Notes |
|---|---|---|---|
| 9.1 | Terminal tabs with scrollback replay, SIGINT group interrupt, restart/clear | `gap` | Port terminal panel with tabs, scrollback, SIGINT, restart, clear |
| 9.2 | Git stage/unstage/commit/amend/push/publish panel | `gap` | Port git operations panel with all listed commands |
| 9.3 | Model-written commit message, staged-patch-only, bounded by `commitMessageMaxBytes` | `gap` | Port with `allowCommitMessageDraft: false` default |
| 9.4 | Background-jobs panel with delayed output visibility | `partial` | Extend `ui-jobs` to panel surface; implement delayed output |
| 9.5 | Preview panel (dev server / file / URL / scratchpad) | `partial` | Extend `ui-workbench-files` to preview panel with listed modes |
| 9.6 | Files browser with hidden-entry toggle + size-only binary preview | `partial` | Add hidden-entry toggle and binary size-only preview rule |
| 9.7 | Browser panel (loopback HTTP including, desktop = Electron webview) | `gap` | Port from DSH core `sidebar-browser`; implement HTTP(including loopback) + Electron webview split |
| 9.8 | Document preview (text/code/excel/PDF/image/Office) with `excel/worker` off-main-thread | `gap` | Port document preview package; implement `excel/worker` off-main-thread |

---

## 10. Summary

| Category | parity | partial | gap | xlaunch-superior |
|---|---|---|---|---|
| Left Column Shell | 6 | 1 | 2 | 0 |
| Frame | 1 | 1 | 9 | 2 |
| Right Sidebar | 0 | 2 | 8 | 0 |
| Docking Engine | 0 | 1 | 7 | 0 |
| Adjacent Packages | 2 | 1 | 6 | 0 |
| Version Badge | 0 | 1 | 0 | 0 |
| Geometry | 0 | 0 | 4 | 2 |
| Security & Containment | 0 | 0 | 8 | 0 |
| Terminal & Preview | 0 | 2 | 7 | 0 |
| **Total** | **9** | **9** | **51** | **4** |

**Next step:** Step 6 — Author modernization plan with complete functions for every gap row, in dependency order, with rollback and release-train placement.