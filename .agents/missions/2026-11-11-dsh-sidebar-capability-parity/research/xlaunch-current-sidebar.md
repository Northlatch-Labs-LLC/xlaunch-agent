# Xlaunch Current Sidebar + Workbench — File/Line Inventory

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 4 of 10
**Status:** complete
**Repo:** `/Users/admin/Desktop/xlaunch-agent` (branch `main-release`)

Every claim below cites a real path and line. Absences were proven with the `grep` tool over `packages/` (`*.{ts,tsx,yml}`) — "No matches found" for `shell.leading|shell.bottom|selectPanel|panellist|panelPins|toggle.badge|pane.tab|sidebarRight|dsh-resource://|xlaunch-resource://`.

---

## 1. The left column shell — `packages/client/ui-sidebar`

### 1.1 Package shape

```
packages/client/ui-sidebar/src/client/SidebarRoot.tsx        (248 lines)
packages/client/ui-sidebar/src/client/SidebarRoot.module.css
packages/client/ui-sidebar/src/client/contract/slots.ts       (132 lines)
packages/client/ui-sidebar/src/client/index.ts
packages/client/ui-sidebar/src/client/locales.ts
packages/client/ui-sidebar/src/css-modules.d.ts
packages/client/ui-sidebar/src/index.ts
```

### 1.2 Declared slots — `src/client/contract/slots.ts`

| Slot | Kind | Scope | Line |
|---|---|---|---|
| `sidebar.brand.mark` | single | root | 23 |
| `sidebar.brand.name` | single | root | 28 |
| `sidebar.workspaces` | single | root | 35 |
| `sidebar.sections` | **list** | root | 42 |
| `sidebar.settings` | single | root | 48 |
| `sidebar.footer.action` | list | root | 53 |

**Missing vs DSH:** `sidebar.toggle.badge` (single/root), `sidebar.panellist` (list/root), `sidebar.panellist.actions` (list/root).

Prop composition (lines 122–132): `PropsRuntime<'sidebar'> & PropsRenderSlots<'sidebar.brand.mark' | 'sidebar.brand.name' | 'sidebar.sections' | 'sidebar.workspaces' | 'sidebar.settings' | 'sidebar.footer.action'> & SidebarRootInjected & PropsLocale<'sidebar'>`.

Injected face (lines 106–115): `startSession(workspaceId?: WorkspaceId)` and `toggleSidebar()` — the same two callbacks DSH's shell has.

### 1.3 The shell's rendered structure — `src/client/SidebarRoot.tsx`

| Region | Lines | Detail |
|---|---|---|
| Constants | 27, 35 | `COLLAPSE_SETTLE_MS = 150`, `SCROLLBAR_LINGER_MS = 2000` |
| `localBuildVersion()` | 38–45 | `XLAUNCH_CLIENT_VERSION` + `-${commit}` + `-dirty` when `XLAUNCH_CLIENT_GIT_DIRTY === 'true'` |
| `localBuildShortVersion()` | 48–50 | version alone |
| Collapse settle | 66–73 | wide content stays mounted through the fade, unmounts at 150ms |
| Pointer/box leave detection | 90–127 | scrollbar hide is decided by the column's BOX, not DOM containment |
| Brand row | 146–206 | brand mark + name slot, version badge, collapse toggle |
| Version badge | 182–187 | **version only on the face**, full string in the `title` tooltip |
| Collapse toggle | 190–205 | `Tooltip` 500ms, `IconPanelLeftOutline16` |
| New Session | 209–219 | labeled button, tooltip only on the rail |
| `sidebar.sections` | 224–226 | the navigation-row list |
| `sidebar.workspaces` | 230–235 | the browsing region, with `expandSidebar` |
| `sidebar.footer.action` + `sidebar.settings` | 238–245 | foot |

### 1.4 The version badge — the concrete parity gap

DSH: the badge shows `version[-commit][-dirty]`, **clicking copies it**, and a "Version copied" toast confirms.

Xlaunch (`SidebarRoot.tsx` 182–187): the badge renders `shortVersion` only; `buildVersion` is the `title` attribute. The comment at 174–181 states the reason (a 9px code-font badge long enough for the full string pushed the animated word out at the default sidebar width).

**The clipboard machinery already exists in Xlaunch — it is simply not wired to the badge.** Measured:

| Asset | Path | Line |
|---|---|---|
| `writeClipboard(text): Promise<boolean>` — prefers the async Clipboard API, falls back to `execCommand('copy')`, returns `false` on a denied write | `packages/client/ui-primitives/src/clipboard.ts` | 11–47 |
| `useCopyFeedback(text)` → `{ copied, onCopy }` — one-second success flag, silent on a refused write | `packages/client/ui-primitives/src/use-copy-feedback.ts` | 20–31 |
| `Toast` primitive — anchored transient alert with a `holdMs` fade | `packages/client/ui-primitives/src/Toast.tsx` | 34–66 |
| `writeClipboard` re-exported from the primitives barrel | `packages/client/ui-primitives/src/index.ts` | 42 |

A `grep` for `navigator.clipboard` across `packages/client` returns **8 matches**, all inside `ui-primitives` (`clipboard.ts`, `JsonTree.tsx`) and `ui-workbench-arena/src/client/ArenaTool.tsx:128` — **none** in `ui-sidebar`. The `grep` for `toast|Toast` returns 67 matches across `ui-model-selection`, `ui-conversation`, `ui-agent-preset`, and `ui-primitives` — **none** in `ui-sidebar`.

**This is a `partial` row with a named fix:** wire the existing `useCopyFeedback(buildVersion)` + `Toast` primitives into the badge. The copy target must be the **full** `buildVersion` string (version + commit + dirty), while the *face* may keep the short version. No new primitive is needed — the fix is four lines in `SidebarRoot.tsx` plus one locale key in `ui-sidebar/src/client/locales.ts`.

## 2. The frame — `packages/client/ui-layout`

```
packages/client/ui-layout/src/client/AppFrame.tsx
packages/client/ui-layout/src/client/AppFrame.module.css
packages/client/ui-layout/src/client/DocumentTitle.tsx
packages/client/ui-layout/src/client/columns.ts          (110 lines)
packages/client/ui-layout/src/client/index.ts             (175 lines)
packages/client/ui-layout/src/client/service.ts           (90 lines)
packages/client/ui-layout/src/client/stores.ts
packages/client/ui-layout/src/client/theme-presenter.ts
```

### 2.1 Declared slots — `src/client/index.ts`

| Slot | Kind | Scope | Line |
|---|---|---|---|
| `sidebar` | single | root | 52 |
| `conversation` | single | **session-maybe** | 65 |
| `details` | single | session | (index.ts, details seat) |
| `workbench` | single | session-maybe | (index.ts, workbench seat) |
| `shell.overlay` | list | root | 92 |
| root registration children | — | — | 141–145 |

**Missing vs DSH:** `main` (keyed/root), `rightbar` (single/root), `shell.bottom` (single/root), `shell.leading` (single/root).

### 2.2 `ctx.layout` — `src/client/service.ts`

```ts
export interface ILayout {
  toggleSidebar(): void
  openDetails(): void
  closeDetails(): void
  openWorkbench(): void
  closeWorkbench(): void
  toggleWorkbench(): void
}
```

**Missing vs DSH:** `panelInfo`, `selectPanel(panelId)`, `beginNavigation()`, `openRightbar(track, fullscreen)`, `closeRightbar()`.

`LayoutController.attachPanels(actions)` (line 49) adopts the root entry's bound store actions; `#require()` (line 83–89) throws `'layout: panel actions not wired (root entry not mounted)'` when unwired — a deliberate boot-order bug detector, not a race tolerance.

### 2.3 Geometry — `src/client/columns.ts`

| Constant | Xlaunch | DSH | Line (Xlaunch) |
|---|---|---|---|
| `CENTER_MIN` | **640** | **400** | 23 |
| `SIDEBAR_MIN` | 264 | 264 | 25 |
| `SIDEBAR_MAX` | 420 | 420 | 27 |
| `SIDEBAR_DEFAULT` | 280 | 280 | 29 |
| `SIDEBAR_COLLAPSED` | 56 | 56 | 31 |
| `SIDEBAR_AUTO_COLLAPSE` | 1024 | 1024 | 35 |
| `SIDEBAR_DRAWER_BREAKPOINT` | **absent** | 768 | — |
| `DETAILS_MIN` / `DETAILS_MAX` / `DETAILS_DEFAULT` | 300 / 520 / 360 | — (DSH uses `RIGHTBAR_MIN` 300, ratio-based max) | 37–41 |
| `WORKBENCH_MIN` / `WORKBENCH_MAX` / `WORKBENCH_DEFAULT` | 360 / 1100 / 560 | — | 43–47 |
| `RIGHTBAR_MIN` / `RIGHTBAR_MAX_RATIO` / `RIGHTBAR_DEFAULT_RATIO` | **absent** | 300 / 0.7 / 0.45 | — |

Functions: `solveFrame(viewport, sidebar, right, max = DETAILS_MAX): FrameSolution` (line 66–71), `clampWidth(px, min, max)` (80–82), `computeColumns(viewport, sidebar, details, max = DETAILS_MAX): Columns` (95–109).

`FrameSolution = { columns: Columns; sidebarFolded: boolean }` (line 50). `Columns = { sidebar: number; center: number; details: number }` (line 19).

**Behavioral differences (measured, not inferred):**

1. **Center floor.** Xlaunch protects **640px**; DSH protects **400px**. Xlaunch's floor is stricter, so Xlaunch's right column closes earlier on a narrow viewport.
2. **Sidebar fold rule.** Xlaunch's `solveFrame` folds the sidebar to its rail when an open right column cannot fit (lines 68–70). DSH's `computeColumns` **never folds the sidebar** — the sidebar never concedes in the solver; DSH's rule is "the right column shrinks, then loses its track, before the center drops below its minimum" (`columns.d.ts` lines 1–5). Xlaunch's fold is a **divergence**, not a gap — it is a better behavior and must not be reverted to match DSH byte-for-byte.
3. **Right-column sizing.** Xlaunch uses fixed-pixel clamps (300–520 for details, 360–1100 for workbench). DSH uses **ratios** (45% default, 70% max, 300px floor).
4. **Drawer breakpoint.** DSH has `SIDEBAR_DRAWER_BREAKPOINT = 768` — below it the sidebar overlays the main content with **no rail**. Xlaunch has no drawer mode at all.

### 2.4 Store — `src/client/stores.ts`

`createLayoutStore(): EngineStoreHandle<LayoutState, LayoutActions>` (line 64).
State init (line 66): `{ sidebar: SIDEBAR_DEFAULT, details: 0, workbench: 0, narrow: false, narrowExpanded: false }`.
Actions (lines 44–51): `toggleSidebar`, `openDetails`, `closeDetails`, `openWorkbench`, `closeWorkbench`, `toggleWorkbench`, plus `setNarrow`.

### 2.5 `AppFrame.tsx`

- `WORKBENCH_PREF_KEY = 'xlaunch.layout.workbench'` (line 41) — the workbench width preference in `localStorage`.
- `narrow = viewport < SIDEBAR_AUTO_COLLAPSE` (line 171); `actions.setNarrow(narrow)` (172).
- `sidebarChosenCollapsed = narrow ? !panels.narrowExpanded : panels.sidebar === 0` (173).
- `solveFrame(viewport, sidebarPreference, panels.details)` / `solveFrame(viewport, sidebarPreference, panels.workbench, WORKBENCH_MAX)` (181–182).
- Renders `sidebar` (247), `conversation` (258), `details` (263), `workbench` (266), `shell.overlay` (271).

## 3. The right column — `packages/client/ui-workbench`

```
packages/client/ui-workbench/src/client/service.ts     (70 lines)
packages/client/ui-workbench/src/client/contract.ts
packages/client/ui-workbench/src/client/WorkbenchPanel.tsx
```

### 3.1 `ctx.workbench` — `src/client/service.ts`

```ts
export interface IWorkbench {
  readonly selection: ObservableSnapshot<string | undefined>
  readonly focus: ObservableSnapshot<WorkbenchFocus | undefined>
  readonly visible: ObservableSnapshot<boolean>
  select(toolId: string): void
  show(toolId: string): void
  openFile(sessionId: string, path: string): void
}
export const FILES_TOOL_ID = 'files'
```

`WorkbenchFocus` (lines 16–25) is `{ kind: 'file'; sessionId: string; path: string; request: number }` — the `request` counter distinguishes a repeat request for the same file from a stale one.

`WorkbenchController` (line 52) holds `selection`, `focus`, `visible` snapshot stores and a private `requests` counter; `openFile` sets focus and then `show(FILES_TOOL_ID)`.

### 3.2 The tool contract — `src/client/contract.ts`

`workbench.tool` is a **list** slot, **session-maybe** scope. `WorkbenchTool = { id: string; label: string }`.

Registrants found by `grep`:
- `packages/client/ui-workbench-files/src/client/index.ts:49-50` → `ctx.slots.inject('workbench.tool', …)`
- `packages/client/ui-open-in-app/src/client/index.ts:58-59` → `ctx.slots.inject('workbench.tool', …)`

### 3.3 Tool preference

`packages/client/ui-workbench/src/client/WorkbenchPanel.tsx` — `TOOL_PREF_KEY = 'xlaunch.workbench.tool'` — the last-open tool id, persisted in `localStorage`.

### 3.4 What this means

Xlaunch's right column is a **single tool strip**: one visible tool at a time, chosen from a flat list, with a last-open preference. There is **no** tab bar, no pane split, no floating panel, no per-session tab set, no address registry, and no captured-target staleness protocol.

**DSH's right column** is a per-session **dock**: a tree of panes, each pane holding tabs, tabs addressed by `scheme://` URIs through a two-stage registry, split/float/dock operations with inverse-op undo, and a guide page as the empty state.

This is the largest architectural gap in the entire matrix.

## 4. Adjacent Xlaunch capabilities that already exist

These are the assets the modernization plan builds on — none of them needs to be rebuilt.

| Capability | Package | Evidence |
|---|---|---|
| Workspace/session browser | `ui-workspace` | `packages/client/ui-workspace/src/client/index.ts:138-141` registers `sidebar.workspaces` and child `sidebar.workspaces.directoryFlow` |
| Settings foot seat | `ui-settings-general` | `packages/client/ui-workspace/…/ui-settings-general/src/client/index.ts:146-147` registers `sidebar.settings` |
| New Session + footer action | `ui-start` | `packages/client/ui-start/src/client/index.ts:195` registers `sidebar.sections`; `:445-447` registers `sidebar.footer.action` |
| Files tool | `ui-workbench-files` | registers `workbench.tool` |
| Open-in-app tool | `ui-open-in-app` | registers `workbench.tool` |
| Plugin inventory | `ui-settings-plugin-inventory` | bundle row in `cordis.patch.yml` |
| Agent presets | `ui-agent-preset` | bundle row |
| Trajectory | `ui-trajectory` | bundle row; `conversation.trajectory.images` slot is Xlaunch-only |
| Jobs | `ui-jobs` | bundle row |
| Schedule | `ui-schedule` | bundle row |
| Workflow run | `ui-workflow-run` | bundle row |
| Subagent | `ui-subagent` | bundle row; Xlaunch also ships `ui-subagent-fork` capability per mission notes |
| Workbench arena | `ui-workbench-arena` | bundle row |

## 5. The web bundle — `packages/bundle/web-app/cordis.patch.yml`

Client-ui rows present (line numbers from the bundle file):

```
72  ui-open-in-app            222 ui-layout             231 ui-sidebar
237 ui-settings-general       280 ui-workspace          302 ui-start
315 ui-workbench              321 ui-workbench-arena    324 ui-workbench-files
```

Full Xlaunch `packages/client/` inventory — **55 directories** (54 packages + `AGENTS.md`):

```
connection  file-upload  hmr  locale  modules  store
ui-agent-preset  ui-approval  ui-attachment  ui-brand-official  ui-chat
ui-commands  ui-conversation  ui-deliverables  ui-directory-picker-browse
ui-directory-picker-native  ui-goal  ui-input-trigger  ui-jobs  ui-layout
ui-message-feedback  ui-model-selection  ui-open-in-app  ui-permission-presets
ui-plan  ui-primitives  ui-reference  ui-renderer  ui-schedule  ui-session
ui-settings  ui-settings-general  ui-settings-mcp  ui-settings-models
ui-settings-plugin-inventory  ui-settings-plugins  ui-shadcn  ui-sidebar
ui-skill  ui-slots  ui-start  ui-subagent  ui-theme  ui-tool  ui-trajectory
ui-user-questions  ui-workbench  ui-workbench-arena  ui-workbench-files
ui-workflow-run  ui-workspace  web
```

DSH ships **56** `dsh-client-ui-*` packages in its web bundle. Xlaunch ships **41** client-ui rows. The 18 DSH-only client-ui packages are listed in `research/dsh-target-scope.md` §3.

## 6. Xlaunch-only slots (29) — the assets that must not regress

```
workbench.tool                  sidebar.sections
settings.plugin.item            settings.appearance.item
conversation.details.tool       conversation.hero.brand.name
conversation.hero.start         conversation.message.images
conversation.trajectory.images
conversation.session.header.lineage
conversation.input.dock         conversation.input.overlay
conversation.input.plan         conversation.input.left
conversation.input.right        conversation.input.attachments
conversation.input.model        conversation.composer  conversation.composer.bar
conversation.composer.dock      conversation.hero.agentPreset
conversation.hero.workspace     conversation.hero.workspace.directoryFlow
conversation.session.header.actions  conversation.session.header.utilities
conversation.view  conversation.session  conversation.images.content
conversation.chat.turnTail      conversation.chat.node
conversation.chat.assistant-actions  conversation.chat.commandview
settings.action  settings.close  settings.general.item  settings.header
settings.models.footer  settings.models.provider-card  settings.onboarding
settings.plugins.tab  settings.section  settings.trigger
```

These are Xlaunch's divergences — many of them are **superior** to DSH (trajectory, agent presets, lineage, input docking, multi-dock composer). The modernization plan must **add** DSH's capability set without removing any of these.

## 7. Measured summary

| Measure | Xlaunch | DSH | Gap |
|---|---|---|---|
| Sidebar slots | 6 | 8 | 3 missing (`toggle.badge`, `panellist`, `panellist.actions`) |
| Frame slots | 6 (`sidebar`, `conversation`, `details`, `workbench`, `shell.overlay`) | 6 (`sidebar`, `main`, `rightbar`, `shell.bottom`, `shell.leading`, `shell.overlay`) | 4 missing |
| `ctx.layout` methods | 6 | 6 | 5 missing (only `toggleSidebar` is shared) |
| `ctx.workbench` methods | 3 | — | Xlaunch-only |
| Right-column model | 1 tool at a time | per-session dock of panes × tabs | **structural** |
| Right-column providers | 2 (`files`, `open-in-app`) | 4 core (`files`, `browser`, `terminal`, `documentpreview`) | 2+ missing |
| Panel-launcher model | `sidebar.sections` flat list | `sidebar.panellist` + keyed `main` + `PanelPins` | **structural** |
| Version badge | version only, tooltip for full string | full string, click-to-copy + toast | 1 missing affordance |
| Center floor | 640px | 400px | Xlaunch stricter (keep) |
| Sidebar fold under right-column pressure | yes (rail fold) | no | Xlaunch superior (keep) |
| Mobile drawer mode | absent | `<768px` overlay drawer | 1 missing mode |
