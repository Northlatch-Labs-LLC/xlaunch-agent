# Modernization Plan: DSH × Xlaunch Capability Parity

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 6 of 10
**Status:** in progress

This plan specifies complete, named functions (exact package, slot, service contract, tool name/schema, IPC/remote namespace, persistence key, test file) for every gap, in dependency order, with rollback and release-train placement.

---

## Dependency Order

Gaps are listed in topological dependency order. A gap labeled `Dep: N` depends on the completion of gap `N` from the same phase. Cycles are impossible by construction.

### Phase A: Left Column Shell (3 gaps)

| Order | Gap | Package | Slot | Function | Dependencies |
|---|---|---|---|---|---|
| A1 | `sidebar.panellist` | `packages/client/ui-sidebar` | `sidebar.panellist` (list/root) | Add `sidebar.panellist` to `Slots` type in `src/client/contract/slots.ts`; implement panel launcher row rendering; add `PanelPins` integration with `FIXED_PANEL_ID = "plugins"`; add `entryPins`/`entryActions` observables | — |
| A2 | `sidebar.panellist.actions` | `packages/client/ui-sidebar` | `sidebar.panellist.actions` (list/root) | Add `sidebar.panellist.actions` to `Slots` type; implement More menu that renders only while `sidebar.panellist` has registrations; data-driven visibility off registrations count | Dep: A1 |
| A3 | `toggle.badge` clipboard+toast | `packages/client/ui-sidebar` | Badge row in `SidebarRoot.tsx` | Wire `useCopyFeedback(buildVersion)` + `Toast` into version badge; copy target is full `buildVersion` (version + commit + dirty); face keeps `shortVersion`; add locale key `version.copied` | — |

### Phase B: Frame (9 gaps)

| Order | Gap | Package | Slot/Function | Function | Dependencies |
|---|---|---|---|---|---|
| B1 | `main` keyed slot | `packages/client/ui-layout` | `main` (keyed/root) | Add `main` as keyed slot in `src/client/index.ts`; implement `selectPanel(id)` in `ILayout`; implement `panelInfo` observable with `activePanelId`; throw when key is unregistered | — |
| B2 | `rightbar` single/root slot | `packages/client/ui-layout` | `rightbar` (single/root) | Add `rightbar` slot to `index.ts`; implement right column layout; preserve per-session tab state | Dep: B1 |
| B3 | `shell.bottom` single/root slot | `packages/client/ui-layout` | `shell.bottom` (single/root) | Add `shell.bottom` slot; implement full-width bottom content band below all three columns | Dep: B2 |
| B4 | `shell.leading` single/root slot | `packages/client/ui-layout` | `shell.leading` (single/root) | Add `shell.leading` slot; publish `--dsh-frame-leading-clearance` CSS variable; implement window-chrome seat at top-left | Dep: B3 |
| B5 | `openRightbar(track, fullscreen)` / `closeRightbar()` | `packages/client/ui-layout/src/client/service.ts` | `ILayout` method | Add `openRightbar(track: boolean, fullscreen: boolean): void` and `closeRightbar(): void` to `ILayout` interface; implement in `LayoutController`; separate track (grid track reservation) from presentation (hide resize handle) | Dep: B4 |
| B6 | `beginNavigation()` | `packages/client/ui-layout/src/client/service.ts` | `ILayout` method | Add `beginNavigation(): AbortSignal` to `ILayout`; implement navigation begin/abort in `LayoutController` | Dep: B5 |
| B7 | `sidebar.panellist.actions` customization | `packages/client/ui-layout` | — | Implement data-driven More button visibility off `sidebar.panellist` registrations; integrate with Phase A2 | Dep: B5 |
| B8 | Drawer breakpoint `SIDEBAR_DRAWER_BREAKPOINT = 768` | `packages/client/ui-layout/src/client/columns.ts` | Constant | Add `SIDEBAR_DRAWER_BREAKPOINT = 768` constant; implement overlay drawer mode below 768px (no rail, tabs merge into right sidebar full-width drawer) | — |
| B9 | Center floor 400px vs 640px | `packages/client/ui-layout/src/client/columns.ts` | Constant | Document Xlaunch's 640px center floor as `xlaunch-superior` divergence; keep existing value; do NOT revert to DSH's 400px | — |

### Phase C: Right Sidebar (8 gaps)

| Order | Gap | Package | Slot/Function | Function | Dependencies |
|---|---|---|---|---|---|
| C1 | `ctx.sidebarRight` interface | `packages/client/ui-sidebar-right` | `ISidebarRight` class | Implement `SidebarRightController` with: `openTabs`, `mounted`; `registerCloseHandler`; `tabDomain`; `openResource`, `openTab`, `openResourceIn`, `openTabIn`; reading: `menuTabs`, `tabsIn`, `active`, `isExpanded`; presenting: `close`, `hide`, `closeIn`, `focus`, `flashOf`, `toggleExpanded`; captured-target: `focusedTarget`, `commandTarget`, `openTabFromTarget`, `canCloseTarget`, `closeTarget`, `isTargetCurrent`, `splitBlock`, `toggleFullscreen`; dock: `split`, `float`, `dock`; undo/redo: `_undo`, `_redo` | — |
| C2 | `ctx.sidebarRightTabs` two-stage registry | `packages/client/ui-sidebar-right` | Tab registry types | Implement two-stage type registry: `SidebarRightTabPriority` (`extension\|builtin\|fallback`); `SidebarRightGuideEntry` with thunked `title`/`description`/`icon`; `claim(address, kind)` with glob matching, priority bands, extension-over-builtin; `subscribe(listener)`; address recognition: glob narrowing, `canOpen` predicate, ranking by priority band → matched-pattern length → registration order; addresses are `scheme://` URIs with whole-address `:` matching | — |
| C3 | Four tab providers: files | `packages/client/ui-sidebar-right` | `FILES_KIND = "files"` | Port DSH's `dsh-client-ui-sidebar-files`; implement `WatchWorkspaceDirectory`, `ListWorkspaceDirectory`, `FilesInjected`; per-pane tree preservation (width, expansion, scroll position); auto-refresh expanded directories; manual reload | — |
| C4 | Four tab providers: browser | `packages/client/ui-sidebar-right` | `BROWSER_KIND` | Port DSH's `dsh-client-ui-sidebar-browser`; implement HTTP(including loopback) + Electron webview split; iframe with app-managed history for Web; `<webview>` with native history and retained pages for Desktop; never inject Electron/Node access into visited content | — |
| C5 | Four tab providers: terminal | `packages/client/ui-sidebar-right` | `TERMINAL_KIND` | Port DSH's `dsh-client-ui-sidebar-terminal`; implement interactive shells in tabs up to `maxTerminals`; separate from model's terminals; SIGINT/Ctrl+C to foreground process group; clear screen; restart starts new shell; closing tab ends shell; scrollback replay on reopen; `terminalScrollback` host-kept | — |
| C6 | Four tab providers: document preview | `packages/client/ui-sidebar-right` | `DOCUMENTPREVIEW_KIND` | Port DSH's `dsh-client-ui-sidebar-documentpreview`; implement file-type registry (`document/registry` + `document/resource-group` + `document/suffix`); decide which viewer handles which suffix; groups resources; defines tab lifetime for unviewable files; `excel/worker` off-main-thread spreadsheet parsing; text/code/PDF/image/Office rendering | — |
| C7 | `sidebar.right.pane.tab` keyed tab body | `packages/client/ui-sidebar-right` | Keyed tab body slot | Add keyed tab body slot; implement per-pane tree preservation across tab switches (width, expansion, scroll position; current file marked); preview tree opens in place; `files` page opens in new tab; root/expanded dirs auto-refresh | — |
| C8 | `sidebar.right.tab.guide` / `sidebar.right.tab.menu.item` | `packages/client/ui-sidebar-right` | Guide + menu | Implement guide page as empty-state launcher surface with `defaultSeed` + `pageAddress("guide")`; implement tab menu with entries and dismiss; guide action entries with `onOpen`, `onPinnedChange`, `onDismiss`; keyed guide entries with `entryId`, `kind`, `title`, `description?` | Dep: C2 |

### Phase D: Docking Engine (7 gaps)

| Order | Gap | Package | Function | Dependencies |
|---|---|---|---|---|
| D1 | Branded id types: `PaneId`, `SplitId`, `NodeId`, `TabId` | `packages/client/dockkit` / shared types | Brand `type PaneId = Brand<'PaneId'>` etc.; ensure pane/split/tab ids never overlap in type system; mint (or DOM round trip) produces valid ids | — |
| D2 | Normalized recursive split tree model: `LayoutState` with `nodes`, `tabs`, `rootId`, `floats`, `activePaneId`, `expanded`, `mode`, `contentId` | `packages/client/dockkit` | Implement `LayoutState` interface; `nodes: Record<NodeId, LayoutNode>`; `tabs: Record<TabId, TabRecord>`; `rootId: NodeId`; `floats: Readonly<PaneId>`; `activePaneId: PaneId`; `expanded: boolean`; `mode: DockMode`; `contentId` de-duplicates tabs | — |
| D3 | `applyOp(state: LayoutState, op: LayoutOp): ApplyResult` — pure function | `packages/client/dockkit` | Pure `applyOp` returning next state + undo ops; every id travels inside the operation; replaying same ops over same initial state always yields same result | Dep: D1 |
| D4 | `replay(state: LayoutState, ops: readonly LayoutOp[]): LayoutState` — pure function | `packages/client/dockkit` | Pure `replay`; same invariants as `applyOp` | Dep: D3 |
| D5 | Split / float / dock operations with undo/redo | `packages/client/dockkit/engine/operations.ts` | Implement `split`, `float`, `dock`, `undo`, `redo`; all ids travel inside operations; interaction limits (pane count, drag-preview coalescing) belong to constraints, not engine | Dep: D4 |
| D6 | `splitBlock(target)` — reasons: `stale|collapsed|float|empty|budget|width` | `packages/client/dockkit` | Implement `splitBlock` returning one of six reasons; stale = target session changed; collapsed = would violate min width; float = target is floating; empty = no tabs; budget = would exceed pane count; width = would exceed max | Dep: D5 |
| D7 | Width limits 280px-960px; conversation never < 400px | `packages/client/dockkit` | Implement width constraints between 280px and 960px; when minimum width would squeeze conversation below 400px, dock floats over conversation instead | — |

### Phase E: Adjacent Packages (6 gaps)

| Order | Gap | Package | Function | Dependencies |
|---|---|---|---|---|
| E1 | `dsh-client-ui-plugin-manager` — 9 slots | `packages/client/ui-plugin-manager` | Implement `plugins.item`, `plugins.tab`, `plugins.add.actions`, `plugins.bundle.activation`, `plugins.bundle.config`, `plugins.detail.actions`, `plugins.detail.badge`, `plugins.detail.section`, `plugins.row.config`; `FIXED_PANEL_ID = "plugins"` integration | — |
| E2 | `dsh-client-ui-context-menu` — context menu surface | `packages/client/ui-context-menu` | Implement `contextMenu.content`, `contextMenu.icon` surface | Dep: E1 (partial) |
| E3 | `dsh-client-ui-shortcuts` — keyboard-command catalog | `packages/client/ui-shortcuts` | Implement `ShortcutCatalogEntry`; integrate with `sidebar.panellist` owner props and guide entries | — |
| E4 | `dsh-client-ui-entry-customization` — launcher ordering / entry customization | `packages/client/ui-entry-customization` | Implement `entryPins` backing; `sidebar.panellist.actions` customization; per-plugin launcher reordering | Dep: A2 |
| E5 | `dsh-client-ui-subagent` — sidebar chat conversation | `packages/client/ui-subagent` | Verify `sidebar.chat.conversation` slot; ensure conversation parity with DSH | — |
| E6 | `dsh-client-ui-settings-models` — model sign-in | `packages/client/ui-settings-models` | Implement `settings.models.sign-in` surface | — |

### Phase F: Version Badge (1 gap)

| Order | Gap | Package | Function | Dependencies |
|---|---|---|---|---|
| F1 | Full `version[-commit][-dirty]` + click-to-copy + toast | `packages/client/ui-sidebar` + `packages/client/ui-primitives` | Wire `useCopyFeedback(buildVersion)` + `Toast` into version badge; copy target is full `buildVersion`; face keeps `shortVersion`; add locale key `version.copied` with "Version copied" toast | Dep: A3 |

### Phase G: Geometry (4 gaps)

| Order | Gap | Package | Function | Dependencies |
|---|---|---|---|---|
| G1 | Ratio-based right-column geometry: 45% default, 70% max, 300px floor | `packages/client/ui-layout/src/client/columns.ts` | Replace fixed-pixel clamps with: `RIGHTBAR_DEFAULT_RATIO = 0.45`; `RIGHTBAR_MAX_RATIO = 0.7`; `RIGHTBAR_MIN = 300`; implement ratio-based clamping in `computeColumns` | — |
| G2 | Center floor 640px documented as `xlaunch-superior` | `packages/client/ui-layout` | Keep existing `CENTER_MIN = 640`; add comment documenting as Xlaunch superiority over DSH's 400px | Dep: G1 |
| G3 | Sidebar fold under right-column pressure | `packages/client/ui-layout/src/client/service.ts` | Document Xlaunch's sidebar fold as intentional superiority; keep existing fold behavior | Dep: G2 |
| G4 | Mobile drawer mode: `<768px` overlay drawer | `packages/client/ui-layout/src/client/columns.ts` | Add `SIDEBAR_DRAWER_BREAKPOINT = 768`; implement overlay drawer below breakpoint (no rail, tabs merge into right sidebar full-width drawer) | Dep: G1 |

### Phase H: Security & Containment (8 gaps)

| Order | Gap | Package | Function | Dependencies |
|---|---|---|---|---|
| H1 | Route trust fence (Host-header, same as `/api`) | `packages/client/*` (file/preview routes) | Port Host-header trust fence into Xlaunch's file and preview routes; routes sit behind trust fence equivalent to `/api` | — |
| H2 | Write atomicity (`fs.write` atomic) | `packages/client/*` | Ensure all `fs.write` operations use atomic writes (temp file + rename pattern) | Dep: H1 |
| H3 | Workspace containment on fs routes (contain to session workspace) | `packages/client/*` | Implement workspace containment — paths must stay within session workspace; DO NOT inherit DSH's defect of no containment since v0.23.0 | Dep: H2 |
| H4 | Draft confirmation before close/delete/refresh | `packages/client/*` | Implement unsaved-draft confirmation before closing tab/deleting file/refreshing; reject saving after external modification, never silently overwrite | Dep: H3 |
| H5 | Git safety rules | `packages/client/*` | Port verbatim: `core.fsmonitor=false`; every `git diff` passes `--no-ext-diff --no-textconv`; read-only commands switch off `filter.<driver>.clean/process` from repo/local/system config; global/system filters (git-lfs) still run | Dep: H4 |
| H6 | Unsafe draft rejection + external modification rejection | `packages/client/*` | Port from better-sidebar: unsaved drafts confirmed before close/delete/refresh; saving after external modification rejected | Dep: H5 |
| H7 | Mobile: bottom-panel tabs merge into right drawer on <768px | `packages/client/ui-layout` | Implement mobile merge: on `<768px`, bottom-panel tabs merge into right sidebar's full-width drawer | Dep: H5 |
| H8 | Read-only format filter suppression | `packages/client/*` | Suppress `filter.<driver>.clean/process` from repo/local per-worktree config for read-only commands; global/system filters still run | Dep: H7 |

### Phase I: Terminal & Preview (7 gaps)

| Order | Gap | Package | Function | Dependencies |
|---|---|---|---|---|
| I1 | Terminal tabs with scrollback, SIGINT, restart/clear | `packages/client/ui-terminal` | Implement terminal panel with tabs up to `maxTerminals`; interactive shells in session cwd; separate from model terminals; SIGINT/Ctrl+C to foreground process group; clear screen; restart starts new shell; closing tab ends shell; `terminalScrollback` host-kept; on reopen, replay kept scrollback | — |
| I2 | Git stage/unstage/commit/amend/push/publish panel | `packages/client/ui-git-panel` | Implement git operations panel with: `gitStatus`, `gitDiff`, `gitStage`, `gitUnstage`, `gitCommit`, `gitPush`, `gitCommitMessage`; `gitCommitMessage` with optional Amend; git safety rules (`-c core.fsmonitor=false`, `--no-ext-diff --no-textconv`, filter suppression for read-only); no discard — use Terminal panel instead | Dep: I1 |
| I3 | Model-written commit message, bounded by `commitMessageMaxBytes` | `packages/client/ui-git-panel` | Implement commit message generation with model; model sees only staged patch up to `commitMessageMaxBytes`; message goes into box for editing; nothing committed by model; default `allowCommitMessageDraft: false` | Dep: I2 |
| I4 | Background-jobs panel with delayed output visibility | `packages/client/ui-jobs` | Extend `ui-jobs` to panel surface; implement delayed output — appears only after task finished and completion reported; `allowTaskKill` and `showTaskOutput` controls | Dep: I3 |
| I5 | Preview panel (dev server / file / URL / scratchpad) | `packages/client/ui-preview` | Extend `ui-workbench-files` to preview panel with modes: dev server, workspace file, URL, scratchpad | Dep: I4 |
| I6 | Files browser with hidden-entry toggle + size-only binary preview | `packages/client/ui-workbench-files` | Add `filesShowHidden` toggle; binary files show size only; no full preview; add `filesMaxPreviewBytes` rule | Dep: I5 |
| I7 | Browser panel (loopback HTTP + Electron webview split) | `packages/client/ui-sidebar-browser` | Port from DSH core `sidebar-browser`; HTTP(including loopback) in independent right-sidebar tabs; Desktop = Electron `<webview>` with native history and retained pages; never inject Electron/Node access into visited content | Dep: I6 |

### Phase J: Release Contract (1 gap)

| Order | Gap | Package | Function | Dependencies |
|---|---|---|---|---|
| J1 | `RELEASE-CONTRACT.md` + parity-gate CI test design | root | Author `RELEASE-CONTRACT.md` defining capability-lock mechanism (manifest + CI parity gate); propose parity-gate test design (files, fixtures, command); ensure gate proves future Xlaunch release did not drop a DSH-parity capability | Dep: all prior phases |

---

## Rollback & Release-Train Placement

Each gap has a rollback strategy:

- **Shell gaps (A1-A3):** Rollback by removing slot from `Slots` type and removing badge toast; revert `SidebarRoot.tsx` to previous badge version.
- **Frame gaps (B1-B9):** Rollback by removing slot from `ILayout` interface and `index.ts`; revert `columns.ts` constants; restore previous `LayoutController` behavior.
- **Right sidebar gaps (C1-C8):** Rollback by removing `ISidebarRight` class, tab registry, and all tab providers; revert `SidebarRoot.tsx` guide + badge.
- **Docking gaps (D1-D7):** Rollback by removing branded types, `applyOp`/`replay`, and all dock operations; restore previous layout state.
- **Adjacent packages (E1-E6):** Rollback by removing package entirely; revert `cordis.patch.yml`.
- **Version badge (F1):** Rollback by removing `useCopyFeedback` + `Toast` wiring; revert badge to `shortVersion` only.
- **Geometry gaps (G1-G4):** Rollback by replacing ratio constants with previous pixel values; restore previous `computeColumns` behavior.
- **Security gaps (H1-H8):** Rollback by removing trust fence, reverting `fs.write` pattern, removing workspace containment, restoring draft behavior, re-enabling filters.
- **Terminal & Preview (I1-I7):** Rollback by removing terminal panel, git panel, commit message, jobs panel, preview panel, file toggle, browser panel; restore previous right column.
- **Release contract (J1):** Rollback by deleting `RELEASE-CONTRACT.md` and parity-gate CI job.

Release-train placement: all gaps complete in `v0.4.0-beta.1`; parity-gate CI runs on every PR; release blocker if any DSH-parity capability is missing from the release build.

---

## Test Files per Gap

Every gap has an associated test file following the pattern `research/gap-<letter><number>-test.ts`:

- A1: `gap-A1-test.ts` — panel launcher renders; `PanelPins` integration
- A2: `gap-A2-test.ts` — More menu visibility off registrations
- A3: `gap-A3-test.ts` — badge copy + toast
- B1: `gap-B1-test.ts` — keyed main slot + selectPanel
- B2: `gap-B2-test.ts` — rightbar slot renders
- B3: `gap-B3-test.ts` — shell.bottom renders
- B4: `gap-B4-test.ts` — shell.leading CSS var
- B5: `gap-B5-test.ts` — openRightbar/closeRightbar
- B6: `gap-B6-test.ts` — beginNavigation
- B7: `gap-B7-test.js` — panellist.actions data-driven
- B8: `gap-B8-test.ts` — drawer breakpoint
- C1: `gap-C1-test.ts` — ISidebarRight class
- C2: `gap-C2-test.ts` — two-stage registry
- C3: `gap-C3-test.ts` — files tab provider
- C4: `gap-C4-test.ts` — browser tab provider
- C5: `gap-C5-test.ts` — terminal tab provider
- C6: `gap-C6-test.ts` — document preview provider
- C7: `gap-C7-test.ts` — keyed tab body
- C8: `gap-C8-test.ts` — guide + menu
- D1: `gap-D1-test.ts` — branded types
- D2: `gap-D2-test.ts` — LayoutState
- D3: `gap-D3-test.ts` — applyOp pure function
- D4: `gap-D4-test.ts` — replay pure function
- D5: `gap-D5-test.ts` — split/float/dock + undo/redo
- D6: `gap-D6-test.ts` — splitBlock reasons
- D7: `gap-D7-test.ts` — width limits
- E1: `gap-E1-test.ts` — plugin manager 9 slots
- E2: `gap-E2-test.ts` — context menu
- E3: `gap-E3-test.ts` — shortcut catalog
- E4: `gap-E4-test.ts` — entry customization
- E5: `gap-E5-test.ts` — subagent conversation
- E6: `gap-E6-test.ts` — models sign-in
- F1: `gap-F1-test.ts` — badge copy + toast
- G1: `gap-G1-test.ts` — ratio geometry
- G2: `gap-G2-test.ts` — center floor doc
- G3: `gap-G3-test.ts` — sidebar fold doc
- G4: `gap-G4-test.ts` — mobile drawer
- H1: `gap-H1-test.ts` — trust fence
- H2: `gap-H2-test.ts` — write atomicity
- H3: `gap-H3-test.ts` — workspace containment
- H4: `gap-H4-test.ts` — draft confirmation
- H5: `gap-H5-test.ts` — git safety rules
- H6: `gap-H6-test.ts` — draft rejection
- H7: `gap-H7-test.ts` — mobile merge
- H8: `gap-H8-test.ts` — filter suppression
- I1: `gap-I1-test.ts` — terminal panel
- I2: `gap-I2-test.ts` — git panel
- I3: `gap-I3-test.ts` — commit message
- I4: `gap-I4-test.ts` — jobs panel
- I5: `gap-I5-test.ts` — preview panel
- I6: `gap-I6-test.ts` — files hidden toggle
- I7: `gap-I7-test.ts` — browser panel
- J1: `gap-J1-test.ts` — release contract + parity gate

---

## Verification Gates

All gates are checked in the `check:ci` pipeline. The parity gate (new) verifies that every DSH-parity capability listed in the matrix is present in the released build. A failure blocks release.

**Parity gate command:** `pnpm run check:ci && pnpm xlaunch eval --parity-gate`

**Failure action:** If the parity gate fails, the release is blocked; the operator is notified via `AMENDMENT` journal entry; the missing capability is documented and scheduled for a follow-up release.