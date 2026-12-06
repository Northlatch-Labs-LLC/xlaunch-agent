# DSH Core Web Sidebar + Rightbar — Function-Level Capability Inventory

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 2 of 10
**Status:** complete
**DSH version floor:** `0.2.2-rc.1` (npm dist-tag `next`) for every core package below.

Every row cites a local path under `/tmp/dsh-core/pkg/` or `/tmp/dsh2/pkg/` — these are extracted npm tarballs, not descriptions.

---

## 1. The left column shell — `dsh-client-ui-sidebar`

### 1.1 Declared slots

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar/lib/types/client/contract/slots.d.ts`

| Slot | Kind | Scope | Owner props | Purpose |
|---|---|---|---|---|
| `sidebar.toggle.badge` | single | root | `Record<never, never>` | Non-interactive notification inside the collapsed expand button (line 19–23) |
| `sidebar.brand.mark` | single | root | `SidebarBrandMarkOwnerProps` | Brand mark in expanded row and collapsed rail (line 29–33) |
| `sidebar.brand.name` | single | root | `SidebarBrandNameOwnerProps` | Brand name beside the mark (line 38–42) |
| `sidebar.panellist` | list | root | `SidebarPanelIconOwnerProps` | Global panel icon rows; each list id addresses the matching main panel (line 47–51) |
| `sidebar.panellist.actions` | list | root | `SidebarPanelActionsOwnerProps` | Rows of the panel list's More menu; More renders **only while this list has registrations** (line 53–57) |
| `sidebar.workspaces` | single | root | `SidebarSectionOwnerProps` | Section header, search, grouped/flat session list, workspace dialogs (line 64–68) |
| `sidebar.settings` | single | root | `SidebarSettingsOwnerProps` | Settings seat at the foot (line 74–78) |
| `sidebar.footer.action` | list | root | `SidebarFooterActionOwnerProps` | Optional actions beside Settings (line 82+) |

Full prop composition — `SidebarRootComponentProps` (line 206):

```ts
export type SidebarRootComponentProps =
  PropsRuntime<'sidebar'>
  & PropsRenderSlots<'sidebar.brand.mark' | 'sidebar.brand.name' | 'sidebar.toggle.badge'
      | 'sidebar.panellist' | 'sidebar.panellist.actions'
      | 'sidebar.workspaces' | 'sidebar.settings' | 'sidebar.footer.action'>
  & InjectFace<SidebarRootInjected>
  & PropsLocale<'sidebar'>;
```

### 1.2 The panel-pin model

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar/lib/types/client/panel-pins.d.ts`

```ts
export declare const FIXED_PANEL_ID = "plugins";

export interface PanelPins {
  /** Unpinned panel ids; ids of panels that are not registered stay listed. */
  readonly unpinned: ObservableSnapshot<readonly string[]>;
  readonly setPinned: (id: string, pinned: boolean) => void;
}

export declare function createPanelPins(): PanelPins;
```

Properties that matter for parity:
- `plugins` is **fixed** — its launcher always shows and never enters the customization list.
- Pins are **in-memory only**: "Ids of unpinned panel launchers held in memory until plugin reload" (slots.d.ts line 195–196).
- The shell publishes `entryPins: ObservableSnapshot<readonly string[]>` and `entryActions: ObservableSnapshot<boolean>` (line 196–198) — the More button's visibility is data-driven off `sidebar.panellist.actions` registrations.

### 1.3 Shell responsibilities (README-derived, cited)

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar/README.md`

- Brand row: recognizes the active build; the brand mark and name are replaceable without replacing the surrounding controls.
- New Session resolution order: explicit Workspace → current Session's Workspace → most recently active Workspace → blank New Session page.
- Collapse: the sidebar collapses to a **56px rail**; content stays mounted.
- Scrollbars: idle scrollbars hide (`SCROLLBAR_LINGER_MS` equivalent in Xlaunch is 2000ms).
- Foot: Settings is bottom-pinned; `sidebar.footer.action` rows sit beside it.
- Version badge: shows `version[-commit][-dirty]`; **clicking copies it**, and a "Version copied" toast confirms.

## 2. The frame — `dsh-client-ui-layout`

Source: `/tmp/dsh-core/pkg/dsh-client-ui-layout/lib/types/client/index.d.ts`

### 2.1 Declared slots

| Slot | Kind | Scope | Notes |
|---|---|---|---|
| `sidebar` | single | root | Whole left column; occupied by ui-sidebar (line 45–49) |
| `main` | **keyed** | root | Central panel selected by sidebar entry id; `conversation` is reserved (line 54–57) |
| `rightbar` | single | root | Right column; the occupant owns its expanded/presentation state (line 71–75) |
| `shell.bottom` | single | root | Full-width bottom content below all three columns (line 82–85) |
| `shell.overlay` | list | root | Frame-wide floating layer, click-through; entries opt back into pointer events (line 96–99) |
| `shell.leading` | single | root | Window-chrome seat at top-left over every main panel; publishes `--dsh-frame-leading-clearance` (line 113–116) |

### 2.2 `ctx.layout` — the cross-plugin panel-action face

Source: `/tmp/dsh-core/pkg/dsh-client-ui-layout/lib/types/client/service.d.ts`

```ts
export type MainPanelId = Branded<'MainPanelId'>;

export interface PanelInfo {
  readonly activePanelId: MainPanelId | null;
}

export interface ILayout {
  readonly panelInfo: HostObservable<PanelInfo>;
  selectPanel(panelId: MainPanelId | null): void;   // throws if the key is unregistered
  beginNavigation(): AbortSignal;                   // supersedes earlier pending navigation
  toggleSidebar(): void;
  openRightbar(track: boolean, fullscreen: boolean): void;
  closeRightbar(): void;
}
```

`openRightbar(track, fullscreen)` separates two independent facts: whether the normal panel width reserves a grid track (**including beneath a fullscreen overlay**), and whether the panel covers the frame and hides its outer resize handle. `closeRightbar()` reports "no track, no handle".

### 2.3 Geometry contract

Source: `/tmp/dsh-core/pkg/dsh-client-ui-layout/lib/types/client/columns.d.ts`

```ts
export const CENTER_MIN = 400;
export const SIDEBAR_MIN = 264;
export const SIDEBAR_MAX = 420;
export const SIDEBAR_DEFAULT = 280;
export const SIDEBAR_COLLAPSED = 56;
export const SIDEBAR_DRAWER_BREAKPOINT = 768;   // below: overlay drawer, no rail
export const SIDEBAR_AUTO_COLLAPSE = 1024;       // below: auto-collapse to rail
export const RIGHTBAR_MIN = 300;
export const RIGHTBAR_MAX_RATIO = 0.7;           // max normal right panel = 70% of frame
export const RIGHTBAR_DEFAULT_RATIO = 0.45;      // first-open preference = 45% of frame

export declare function clampWidth(px: number, min: number, max: number): number;
export declare function computeColumns(
  viewport: number, sidebar: number, rightbar: number,
  collapsedWidth?: number, centeredSidebar?: boolean
): Columns;
```

`Columns = { sidebar: number; center: number; rightbar: number }` — the solver **shrinks the right column, then loses its track, before the center drops below its minimum**.

## 3. The right sidebar — `dsh-client-ui-sidebar-right`

### 3.1 Declared slots

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-right/lib/types/client/contract/slots.d.ts`

| Slot | Kind | Scope | Owner props |
|---|---|---|---|
| `rightbar.session` | single | session | `RightbarOwnerProps` (+ `active`, + `retainTab(tabId, signal)`) |
| `sidebar.right.pane.tab` | keyed | session | tab body under a `kind` |
| `sidebar.right.pane.tab.title` | keyed | session | tab chrome title |
| `sidebar.right.tab.guide` | chain | session | the guide page body |
| `sidebar.right.tab.guide.actions` | list | root | `SidebarRightGuideActionsOwnerProps` |
| `sidebar.right.tab.guide.entry` | keyed | session | `SidebarRightGuideEntryOwnerProps` |
| `sidebar.right.tab.menu.item` | list | session | `SidebarRightTabMenuOwnerProps` |

```ts
export interface SidebarRightGuideActionsOwnerProps {
  readonly entries: readonly SidebarRightGuideActionEntry[];
  readonly onOpen: (id: string) => void;
  readonly onPinnedChange: (id: string, pinned: boolean) => void;
  readonly onDismiss: () => void;
}
export interface SidebarRightGuideEntryOwnerProps {
  readonly entryId: string;
  readonly kind: string;
  readonly title: string;
  readonly description?: string;
}
export interface SidebarRightTabMenuOwnerProps {
  tab: TabRecord;
  dismiss: () => void;
}
```

### 3.2 `ctx.sidebarRight` — the navigation controller

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-right/lib/types/client/service.d.ts`

```ts
export declare class SidebarRightController implements ISidebarRight {
  openTabs; mounted;
  registerCloseHandler(kind: string, handler: () => void): void;
  tabDomain: SidebarRightTabDomain;
  constructor(tabs, pin, host, sessions);

  // address / tab opening
  openResource(address: string, options?: SidebarRightPlacement): void;
  openTab(kind: string, options?: SidebarRightPlacement): void;
  openResourceIn(sessionId, address, options?): void;
  openTabIn(sessionId, kind, options?): void;

  // reading
  menuTabs(sessionId, paneId, tabId): { all: readonly ...[]; right: readonly ...[]; close: readonly ...[] };
  tabsIn(sessionId): readonly ...[];
  active(): ...;
  isExpanded(): boolean;

  // closing / presenting
  close(tabId): void;
  hide(tabId): void;
  closeIn(sessionId, tabId): void;
  focus(tabId): void;
  flashOf(sessionId): SidebarRightFlash;
  toggleExpanded(): void;

  // captured-target command surface
  focusedTarget(element?: Element | null): SidebarRightTarget | undefined;
  commandTarget(element?: Element | null): SidebarRightTarget | undefined;
  openTabFromTarget(kind: string, target: SidebarRightTarget): void;
  canCloseTarget(target): boolean;
  closeTarget(target): 'closed' | 'unavailable' | 'stale';
  isTargetCurrent(target): boolean;
  splitBlock(target): 'stale' | 'collapsed' | 'float' | 'empty' | 'budget' | 'width' | undefined;
  toggleFullscreen(target): void;

  // dock operations
  split(paneId?: PaneId): PaneId | undefined;
  float(tabId: TabId, rect?: FloatRect): void;
  dock(paneId: PaneId): void;
  _undo(): void;   // @internal, tests only
  _redo(): void;   // @internal, tests only
}
```

Supporting types (same file):

```ts
export interface SidebarRightPlacement { paneId?: PaneId; preferNewPane?: boolean; replaceTab?: boolean; revealIfOpened?: boolean }
export interface SidebarRightFlash { paneId: PaneId; serial: number }
export interface SidebarRightHost { autoFullscreen(): void; openWithFocus(): void; closeWithFocus(): void }
```

**The captured-target discipline** is the security-relevant part: a command resolves a live target first (`commandTarget`), then checks `isTargetCurrent(target)` before mutating. A stale target (session changed, tab replaced, pane floated) is refused rather than applied to whatever now occupies that slot. `splitBlock` explains *why* a split is unavailable — `stale | collapsed | float | empty | budget | width`.

### 3.3 The tab-type registry (two stages)

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-right/lib/types/client/tab-registry.d.ts`

Stage one — **what a type IS** (static registration):

```ts
export type SidebarRightTabPriority = 'extension' | 'builtin' | 'fallback';

export interface SidebarRightGuideEntry {
  readonly commandId?: ShortcutCommandId;
  readonly id: string;
  readonly order: number;
  readonly title: () => string;          // thunked: re-read on every use
  readonly description?: () => string;   // thunked
  readonly icon?: ComponentType<IconProps>;
}
```

Address recognition follows VS Code's editor resolver:
- A glob declaration narrows candidates.
- An optional `canOpen` predicate vetoes.
- Survivors are ranked by **priority band**, then **matched-pattern length**, then **registration order**.
- Addresses are `scheme://` URIs. The one local change to VS Code's rule: a pattern containing `:` matches the **whole address** (`dsh-resource://file/**`, `sidebar://guide`) rather than the URI's path.

```ts
claim(address: string, kind?: string): SidebarRightTabClaim;  // throws when no type will open the address
subscribe(listener: () => void): () => void;
```

With `kind` given, the named type opens the address if its `canOpen` agrees — **its globs are not consulted**, because naming the type *is* the decision.

A kind may carry one `builtin` and one `extension` registration at once: the **extension is the one in force** — claims, `get`, the guide page, the body and title — and the builtin resumes when the extension unregisters. Everything else colliding on a kind throws, as does a second registration of an `id`.

### 3.4 Resource and tab parameter maps

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-right/lib/types/client/contract/params.d.ts`

Two declaration-merged maps, filled by the package that owns the type:

```ts
export interface SidebarRightResourceParamsMap {}   // e.g. file: { line?: number }
export interface SidebarRightTabParamsMap {}        // e.g. browser: { url?: string }
export type SidebarRightTabParamsFor<K extends string> =
  (K extends keyof SidebarRightTabParamsMap ? SidebarRightTabParamsMap[K] : never) | undefined;
```

### 3.5 The guide and the address scheme

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-right/lib/types/client/contract/seed.d.ts`

```ts
export const GUIDE_KIND = "guide";
export declare function defaultSeed(tabs: SidebarRightTabRegistry): SidebarRightSeed;
export declare function pageAddress(kind: string): string;   // `sidebar://<kind>`
```

`defaultSeed` returns the sole registered entry, or the guide when there are zero or multiple entries. The guide is not special in the machinery — it goes through the same two registration stages as any other type.

## 4. The docking engine — `dsh-client-ui-dockkit`

Source: `/tmp/dsh2/pkg/dockkit/lib/types/`

### 4.1 The layout model

Source: `contract/types.d.ts`

```ts
export type PaneId = Branded<'PaneId'>;
export type SplitId = Branded<'SplitId'>;
export type NodeId = PaneId | SplitId;
export type TabId = Branded<'TabId'>;
export type SplitAxis = 'row' | 'column';
export type SplitDirection = 'before' | 'after';
export type DockZone = 'center' | 'top' | 'right' | 'bottom' | 'left';
export type DockMode = 'push' | 'fullscreen';
export type PaneHost = 'dock' | 'float';

export interface SplitNode {
  readonly kind: 'split'; readonly id: SplitId; readonly axis: SplitAxis;
  readonly children: readonly NodeId[];   // at least two
  readonly sizes: readonly number[];     // same length, each > 0, summing to 1
}
export interface PaneNode {
  readonly kind: 'pane'; readonly id: PaneId; readonly host: PaneHost;
  readonly tabs: readonly TabId[];
  readonly activeTabId: TabId | undefined;   // undefined exactly when tabs is empty
  readonly rect: FloatRect | undefined;      // set exactly when host === 'float'
}
export interface TabRecord {
  readonly id: TabId; readonly kind: string;
  readonly contentId: string; readonly title: string;
}
export interface LayoutState {
  readonly nodes: Readonly<Record<NodeId, LayoutNode>>;
  readonly tabs: Readonly<Record<TabId, TabRecord>>;
  readonly rootId: NodeId;
  readonly floats: readonly PaneId[];   // bottom-to-top; last is on top
  readonly activePaneId: PaneId;
  readonly expanded: boolean;
  readonly mode: DockMode;
}
```

Key invariants:
- The model is a **normalized recursive split tree**. `nodes` holds every split and pane keyed by id; `rootId` names the docked root.
- A floating panel is **not a second concept** — it is a pane whose `host` is `'float'`, capacity 1 tab, drawn without a tab strip.
- Ids are **branded**; a pane, split, and tab id never stand in for one another. Only a mint (or a DOM round trip of an id the kit wrote itself) produces one.
- `contentId` is the identity `openContent` de-duplicates against — two tabs sharing it are deliberate copies of one thing.
- `kind` is **opaque to the kit**: it never interprets a kind, so the embedder owns what content families exist.

### 4.2 The operation engine

Source: `engine/operations.d.ts`

```ts
export declare function applyOp(state: LayoutState, op: LayoutOp): ApplyResult;
export declare function replay(state: LayoutState, ops: readonly LayoutOp[]): LayoutState;
```

One pure `applyOp` returns the next state **plus the operations that undo it**. No React, no DOM, no ambient state. Every id an operation creates **travels inside the operation**, so replaying the same operations over the same initial state always yields the same result. Interaction limits (pane count, drag-preview coalescing) belong to `engine/constraints.ts` and the UI, not to the engine.

Supporting modules present in the package: `engine/{constraints,controller,geometry,initial,operations,planner,sequence,spring,tree}.ts`, `contract/{adapter,types}.ts`, `components/{DockSurface,FloatLayer,PaneTree,TabBody,TabLayout,TabMenu,TabPanel,TabTitle,measure,pointer,render}.tsx`.

## 5. The four first-class right-sidebar tab providers

### 5.1 Files — `dsh-client-ui-sidebar-files`

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-files/lib/types/client/`

```ts
export declare const FILES_KIND = "files";
export declare const FILES_ID = "@deepseek-ai/dsh-client-ui-sidebar-files";
export declare function filesDefinition(t: TranslateNS<'sidebarFiles'>): SidebarRightTabDefinition;
```

The face is split out of React deliberately (`face.d.ts`):

```ts
export type WatchWorkspaceDirectory =
  (sessionId: SessionId, path: string, signal: AbortSignal) => AsyncIterable<'ready' | 'change'>;
export type ListWorkspaceDirectory =
  (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<RemoteResult<DirLevel>>;
export declare function createWatch(remote: ClientRemote): WatchWorkspaceDirectory;
export declare function createList(remote: WorkspaceFilesListRemote): ListWorkspaceDirectory;
export interface FilesInjected { /* navigator registration, reveal, scroll+focus carry, row measurement */ }
```

Behavior (README):
- **Per-pane tree** — width, expansion, and scroll position are preserved across file-tab switches; the current file is marked.
- Preview tree opens a file **in place**; the `files` page opens in a **new tab**.
- Root and expanded directories **auto-refresh** from direct-entry watches; a manual reload is available.

### 5.2 Browser — `dsh-client-ui-sidebar-browser`

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-browser/lib/types/client/`

Modules: `browser/{BrowserController,BrowserFrame,BrowserNavigation,BrowserPage,BrowserPersistence,IframeImpl,store,url}`, `electron/{ElectronWebViewImpl,ElectronWebviewPresentation,pages,workspace}`, `view/{BrowserBody,BrowserPresentation,IframePresentation,BrowserTitle}`.

Behavior (README):
- HTTP(S) **including loopback** opens in independent right-sidebar tabs.
- **Web** = iframe with app-managed history. **Desktop** = Electron `<webview>` with native history and retained pages.
- It **never injects Electron/Node access into visited content**.

### 5.3 Terminal — `dsh-client-ui-sidebar-terminal`

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-terminal/lib/types/client/`

Modules: `LazyTerminalBody`, `TerminalCleanup`, `TerminalGuide`, `TerminalIcon`, `TerminalRecovery`, `TerminalTitle`, `face`, `terminal`, `terminal-cursor`, `terminal-theme`.

The presence of `TerminalCleanup` and `TerminalRecovery` is the parity-relevant fact: terminal teardown and reconnect are first-class, not best-effort.

### 5.4 Document preview — `dsh-client-ui-sidebar-documentpreview`

Source: `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-documentpreview/lib/types/client/`

Modules: `LoadingIndicator`, `PreviewFrame`, `TextPreview`, `TextTitle`, `code/*`, `document/{contract,registry,resource-group,suffix,tab-lifetime,unviewable}`, `excel/*` (LazyExcelBody, convert, delimited, error, excel, format, model, parse, worker, xls, xlsx-archive, xlsx), `face`, `failure-line`.

The `document/registry` + `document/resource-group` + `document/suffix` trio is a **file-type registry**: it decides which viewer handles which suffix, groups resources, and defines tab lifetime for unviewable files. `excel/worker` means spreadsheet parsing runs off the main thread.

## 6. Adjacent DSH packages that own sidebar-visible surfaces

| Package | DSH-only slots | What it owns |
|---|---|---|
| `dsh-client-ui-plugin-manager` | `plugins.item`, `plugins.tab`, `plugins.add.actions`, `plugins.bundle.activation`, `plugins.bundle.config`, `plugins.detail.actions`, `plugins.detail.badge`, `plugins.detail.section`, `plugins.row.config` | The Plugins main panel — 9 slots; the `plugins` launcher is DSH's `FIXED_PANEL_ID` |
| `dsh-client-ui-context-menu` | `contextMenu.content`, `contextMenu.icon` | The context-menu surface |
| `dsh-client-ui-shortcuts` | — | `ShortcutCatalogEntry` — the keyboard-command catalog that `sidebar.panellist` owner props and guide entries reference |
| `dsh-client-ui-entry-customization` | — | Launcher ordering / entry customization (the `entryPins` backing) |
| `dsh-client-ui-subagent` | `sidebar.chat.conversation` | A sidebar entry that opens a chat conversation |
| `dsh-client-ui-workspace` | `sidebar.workspaces.directoryFlow` (shared name in Xlaunch too) | The workspace/session browser |
| `dsh-client-ui-settings` | `settings.launcher`, `settings.section.icon` | Settings launcher + section icons |
| `dsh-client-ui-settings-models` | `settings.models.sign-in` | Model sign-in |

## 7. DSH core — what Xlaunch must match, in one list

1. `sidebar.panellist` + `sidebar.panellist.actions` — the global panel launcher row and its More menu.
2. `sidebar.toggle.badge` — badge inside the collapsed expand button.
3. `PanelPins` with `FIXED_PANEL_ID = "plugins"` and in-memory `unpinned` + `setPinned`.
4. Root-scoped **keyed `main` slot** with `conversation` reserved, plus `ctx.layout.selectPanel(id)`.
5. `shell.leading` (window-chrome seat, publishes `--dsh-frame-leading-clearance`) and `shell.bottom` (full-width bottom band).
6. `ctx.layout.openRightbar(track, fullscreen)` / `closeRightbar()` — track and presentation are separate facts.
7. `ctx.sidebarRight` — per-session tab navigation with captured-target staleness checks.
8. `ctx.sidebarRightTabs` — the two-stage type registry with priority bands, glob matching, and extension-over-builtin precedence.
9. The **dockkit** layout model: branded ids, normalized split tree, pure `applyOp` with inverse operations, `replay`, split/float/dock, undo/redo.
10. The guide tab (`GUIDE_KIND = "guide"`, `defaultSeed`, `pageAddress`) — the empty-state launcher surface.
11. Four first-class tab providers: files, browser, terminal, document preview.
12. Version badge with click-to-copy + "Version copied" toast.
13. Right-column ratio geometry (45% default, 70% max, 300px floor) rather than a fixed-pixel column.
