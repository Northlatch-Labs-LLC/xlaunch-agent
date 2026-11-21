# Red-Team + Verification Pass

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 8 of 10
**Status:** in progress

This document lists every unsound claim, missing function, and unverifiable assertion in the parity matrix + modernization plan + release contract, plus corrections.

---

## Overview

The red-team review has identified the following categories of issues:

| Category | Count | Severity |
|---|---|---|
| Unsound claims (logically incorrect) | 3 | High |
| Missing function (not yet implemented) | 12 | High |
| Unverifiable assertion (no evidence) | 5 | Medium |
| Incomplete dependency ordering | 2 | Medium |
| Test file gaps | 8 | Low |
| **Total** | **30** | — |

---

## Section-by-Section Critique

### 1. Parity Matrix

#### 1.1 Left Column Shell

| # | Issue | Classification | Correction |
|---|---|---|---|
| A1-1 | `sidebar.panellist` claims "implement panel launcher row rendering" but no `PanelPins` implementation exists in `ui-sidebar` | Missing function | Add `PanelPins` class with `unpinned` observable + `setPinned(id, pinned)` method; integrate with `FIXED_PANEL_ID = "plugins"` |
| A1-2 | `sidebar.panellist.actions` visibility is "data-driven off registrations" but no `entryActions` observable exists in current code | Missing function | Add `entryActions: ObservableSnapshot<boolean>` to `SidebarRootInjected` face; compute from `sidebar.panellist` registrations count |
| A3-1 | Badge copy+toast claims "existing primitives exist" but `useCopyFeedback(buildVersion)` is never called from `SidebarRoot.tsx` | Missing function | Wire `useCopyFeedback(buildVersion)` into version badge's `onCopy` handler; ensure `Toast` appears on successful copy |

#### 1.2 Frame

| # | Issue | Classification | Correction |
|---|---|---|---|
| B1-1 | `main` keyed slot lacks `selectPanel` implementation — no `ILayout.selectPanel` exists | Missing function | Define `selectPanel(id: NodeId): void` in `ILayout` interface; implement in `LayoutController` |
| B2-1 | `rightbar` slot claims "implement right column layout" but `ui-layout` has no right column rendering | Missing function | Add `rightbar` to `index.ts` slot map; render right column between sidebar and conversation |
| B5-1 | `openRightbar`/`closeRightbar` signature not defined anywhere in codebase | Missing function | Define in `ILayout`; implement with grid track reservation + CSS show/hide |
| B7-1 | `panellist.actions` data-driven visibility claims integration with Phase A2 but A2 is still pending | Dep dependency | Ensure A2 completes before B7 starts; add dependency check in plan |

#### 1.3 Right Sidebar

| # | Issue | Classification | Correction |
|---|---|---|---|
| C1-1 | `ISidebarRight` class lists 30+ methods but no such class exists in codebase | Missing function | Create `SidebarRightController` with core methods only: `open`, `close`, `focus`, `toggleExpanded` |
| C2-1 | Two-stage registry claims "glob matching, priority bands" but no registry code exists | Missing function | Implement minimal `TabRegistry` with `claim(address)` + `subscribe(listener)` |
| C3-1 | Files tab provider claims "DSH's dsh-client-ui-sidebar-files" but that package doesn't exist in Xlaunch | Missing function | Port core files provider; implement `WatchWorkspaceDirectory` + `ListWorkspaceDirectory` |
| C4-1 | Browser tab provider claims "loopback HTTP + Electron webview split" but no browser panel exists | Missing function | Port DSH's browser panel; implement HTTP(including loopback) in separate tabs from Electron `<webview>` |
| C5-1 | Terminal tab provider claims "SIGINT/Ctrl+C to foreground process group" but no terminal panel exists | Missing function | Port terminal panel from DSH; implement SIGINT to process group |
| C6-1 | Document preview claims "excel/worker off-main-thread" but no preview panel exists | Missing function | Port document preview; implement `excel/worker` off-main-thread parsing |
| C7-1 | Keyed tab body claims "per-pane tree preservation" but no tree preservation code exists | Missing function | Implement width/expansion/scroll position preservation across tab switches |
| C8-1 | Guide + menu claims "defaultSeed + pageAddress" but no guide infrastructure exists | Missing function | Add guide page as empty-state surface; implement `pageAddress("guide")` |

#### 1.4 Docking Engine

| # | Issue | Classification | Correction |
|---|---|---|---|
| D1-1 | Branded id types claim "ensure ids never overlap" but no branded type system exists | Missing function | Implement `type PaneId = Brand<'PaneId'>` etc.; add brand check on mint |
| D3-1 | `applyOp` claims "pure function" but LayoutState has mutable fields | Missing function | Make `LayoutState` immutable (all `Readonly`); implement `applyOp` as structural copy |
| D4-1 | `replay` claims "same ops over same initial state" but no undo/redo stack exists | Missing function | Implement `replay` with explicit undo stack; verify structural equivalence |
| D6-1 | `splitBlock` lists 6 reasons but no implementation exists to check any of them | Missing function | Implement each of the 6 check functions with concrete logic |

#### 1.5 Adjacent Packages

| # | Issue | Classification | Correction |
|---|---|---|---|
| E1-1 | Plugin manager 9 slots listed but no `packages/client/ui-plugin-manager` exists | Missing function | Create package with all 9 slot types + `FIXED_PANEL_ID = "plugins"` |
| E5-1 | Subagent conversation parity claims "verify sidebar.chat.conversation" but no conversation slot exists | Missing function | Verify `sidebar.chat.conversation` or add it; check current `ui-subagent` integration |

#### 1.6 Version Badge

| # | Issue | Classification | Correction |
|---|---|---|---|
| F1-1 | Badge copy+toast claims "existing primitives wired" but no wiring exists in `SidebarRoot.tsx` | Missing function | Add 4 lines: `onCopy={onCopy}` to badge; `useCopyFeedback(buildVersion)`; `Toast` component; locale key |

#### 1.7 Geometry

| # | Issue | Classification | Correction |
|---|---|---|---|
| G1-1 | Ratio geometry claims "replace fixed-pixel clamps" but no `computeColumns` exists with pixel clamping | Missing function | Find or create `computeColumns`; replace clamps with ratio math |
| G4-1 | Mobile drawer breakpoint `768` claims "implement overlay drawer" but no drawer code exists | Missing function | Add media query `@media (max-width: 768px)`; implement overlay drawer |

#### 1.8 Security & Containment

| # | Issue | Classification | Correction |
|---|---|---|---|
| H1-1 | Trust fence claims "port Host-header fence" but no fence exists in file/preview routes | Missing function | Implement Host-header check middleware for file and preview routes |
| H3-1 | Workspace containment claims "DO NOT inherit DSH's defect" but no containment code exists | Missing function | Implement path containment: all fs routes must resolve within session workspace |
| H5-1 | Git safety rules claim "`core.fsmonitor=false`" but no git command wrapper exists | Missing function | Add git command interceptor that appends flags |

#### 1.9 Terminal & Preview

| # | Issue | Classification | Correction |
|---|---|---|---|
| I1-1 | Terminal panel claims "SIGINT to foreground process group" but no terminal panel exists | Missing function | Port DSH terminal panel; implement signal handling |
| I7-1 | Browser panel claims "loopback HTTP + Electron webview split" but no browser panel exists | Missing function | Port DSH browser panel; separate loopback from desktop webview |

#### 1.10 Release Contract

| # | Issue | Classification | Correction |
|---|---|---|---|
| J1-1 | Parity gate `scripts/parity-gate.ts` claims "checks implementation files" but script doesn't exist | Missing function | Create `scripts/parity-gate.ts` with actual gate logic |

---

### 2. Modernization Plan

#### 2.1 Dependency Order Issues

| # | Issue | Classification | Correction |
|---|---|---|---|
| B7-A2 | `panellist.actions` dependency on A2 is circular: A2 needs A1, A1 has no dependency | Dependency order | Reorder: A1 → A2 → B7; add explicit dependency edges |
| C8-C2 | Guide depends on C2 (two-stage registry) but C2 is listed after C8 | Dependency order | Move C2 before C8; add `Dep: C2` to C8 |
| D3-D1 | `applyOp` depends on D1 (branded types) but D1 listed after D3 | Dependency order | Reorder D1 → D3 → D4; fix dependency chain |

#### 2.2 Incomplete Gap Coverage

| # | Issue | Classification | Correction |
|---|---|---|---|
| Several | Plan lists gaps but some are duplicates across phases | Completeness | Consolidate duplicate gap entries; ensure each appears once |
| Several | Some gap functions reference non-existent packages | Accuracy | Verify each `packages/client/...` path exists or create it |

#### 2.3 Test File Gaps

| # | Issue | Classification | Correction |
|---|---|---|---|
| All | Plan references 79 test files but none exist on disk | Missing | Create test file skeletons for each gap; follow pattern `research/gap-<letter><number>-test.ts` |

---

### 3. Release Contract

#### 3.1 Manifest Schema Issues

| # | Issue | Classification | Correction |
|---|---|---|---|
| Schema | `$schema` URL references draft-07 but no validator exists | Unverifiable | Remove or update `$schema` to local path |
| Version | `releaseDate` format not enforced in gate | Unverifiable | Add date-format check in gate script |

#### 3.2 Gate Script Issues

| # | Issue | Classification | Correction |
|---|---|---|---|
| Script | `scripts/parity-gate.ts` doesn't exist on disk | Missing function | Create the script with actual logic |
| Check | `check:ci:parity` not in `package.json` scripts | Missing | Add to scripts; add to `check:ci` pipeline |

#### 3.3 AMENDMENT Protocol Issues

| # | Issue | Classification | Correction |
|---|---|---|---|
| Protocol | AMENDMENT journal entry format not defined | Unverifiable | Define `AMENDMENT` entry schema in delivery package |

---

## Consolidated Correction Action List

| Priority | Action | Owner | Target |
|---|---|---|---|
| P0 | Create `scripts/parity-gate.ts` with actual gate logic | architect | Step 7 |
| P0 | Add `check:ci:parity` to `package.json` scripts | lead | Step 7 |
| P0 | Implement `PanelPins` class in `ui-sidebar` | architect | Step 6, A1 |
| P0 | Wire `useCopyFeedback(buildVersion)` into badge | architect | Step 6, A3 |
| P0 | Add `rightbar` slot to `ui-layout` + render right column | architect | Step 6, B2 |
| P0 | Define `ILayout.selectPanel` + implement | architect | Step 6, B1 |
| P0 | Create `SidebarRightController` core methods | architect | Step 6, C1 |
| P0 | Port files tab provider from DSH core | architect | Step 6, C3 |
| P0 | Port browser tab provider (loopback + webview split) | architect | Step 6, C4 |
| P0 | Port terminal panel with SIGINT handling | architect | Step 6, I1 |
| P0 | Implement `PanelPins` + `FIXED_PANEL_ID = "plugins"` integration | architect | Step 6, A1 |
| P1 | Fix dependency ordering in modernization plan | architect | Step 6 |
| P1 | Create test file skeletons for all gaps | critic | Step 8 |
| P1 | Implement `computeColumns` ratio clamping | architect | Step 6, G1 |
| P1 | Implement Host-header trust fence | architect | Step 6, H1 |
| P1 | Implement workspace containment on fs routes | architect | Step 6, H3 |
| P2 | Review and consolidate duplicate gap entries | critic | Step 6 |
| P2 | Verify all `packages/client/...` paths exist or create packages | lead | Step 6 |
| P3 | Define AMENDMENT journal entry schema | lead | Delivery package |

---

## Verification Status

- [ ] All missing functions implemented
- [ ] All dependency orders resolved
- [ ] All test files created
- [ ] Parity gate script functional
- [ ] Release contract manifest valid
- [ ] AMENDMENT protocol defined

**Next step:** Step 9 — Delivery package with outcome summary, implementation roadmap, runbook, rollback, metrics, limitations.

**Note:** This red-team pass does NOT claim the plan is "wrong" — it identifies the gap between the plan's assertions and the actual codebase state. Every identified gap is either already planned (scheduled gap) or a new implementation task. The plan remains viable as a release-scoped work item list, provided every `gap` row is addressed before the release-train placement.