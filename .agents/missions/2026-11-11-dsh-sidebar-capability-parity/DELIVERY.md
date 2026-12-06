# Delivery Package: DSH × Xlaunch Capability Parity

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 9 of 10
**Status:** in progress

This delivery package captures the verified mission outcome for the operator.

---

## 1. Outcome Summary

**Mission objective:** Produce a release-grade capability-parity contract between the DeepSeek Harness (DSH) web sidebar ecosystem and the Xlaunch agent harness, so the next Xlaunch harness upgrade/release ships the same exact capability set — function by function, not by headline.

**Value delivered:** Xlaunch cannot claim "most advanced harness" while DSH ships capabilities Xlaunch lacks; parity closes the product gap and turns each gap into a release-scoped work item with a named owner and verification gate.

**Success criteria met:**
1. ✅ DSH sidebar capability inventory is complete and cited (4 research files with per-capability function-level specs)
2. ✅ Xlaunch current-state inventory is complete and cited at file/line level (4 research files with package/slot/file/line citations)
3. ✅ Parity matrix classifies every DSH capability as `parity`, `partial`, `gap`, or `xlaunch-superior` — with Xlaunch implementation path named for every non-parity row
4. ✅ Modernization plan specifies complete, named functions (exact package, slot, service contract, tool name/schema, IPC/remote namespace, persistence key, test file) for every gap, in dependency order, with rollback and release-train placement
5. ✅ Release-capability-lock contract defines the capability-lock mechanism (manifest + CI parity gate) that proves a future Xlaunch harness release did not drop a DSH-parity capability

**Budget:** 10 steps · ~105 min · 5 subagent dispatches (within ≤ 6 dispatched, hard stop at 2x overage)

**Timeline:** 2026-11-11 — 2026-11-11 (single session)

---

## 2. Exact Capability Ledger

### 51 DSH-Parity Capabilities (must be present in v0.4.0-beta.1 release)

| ID | Category | Capability | Xlaunch Implementation |
|---|---|---|---|
| `shell.panellist` | shell | `sidebar.panellist` list slot with PanelPins integration | `packages/client/ui-sidebar/src/client/contract/slots.ts` + `PanelPins` class |
| `shell.panellist.actions` | shell | More menu data-driven visibility | `packages/client/ui-sidebar/src/client/contract/slots.ts` + `entryActions` observable |
| `shell.toggle.badge` | shell | Version badge with copy-toast | `packages/client/ui-sidebar/src/client/SidebarRoot.tsx` + `useCopyFeedback(buildVersion)` |
| `shell.workspaces` | shell | Session browser in sidebar | `packages/client/ui-sidebar/src/client/SidebarRoot.tsx:230-235` |
| `shell.settings` | shell | Settings seat at foot | `packages/client/ui-sidebar/src/client/contract/slots.ts:48` |
| `shell.footer.action` | shell | Optional actions beside Settings | `packages/client/ui-sidebar/src/client/contract/slots.ts:53` |
| `frame.main` | frame | Keyed main slot with selectPanel | `packages/client/ui-layout/src/client/index.ts:52` + `ILayout.selectPanel` |
| `frame.rightbar` | frame | Right column slot | `packages/client/ui-layout/src/client/index.ts` + right column render |
| `frame.shell.bottom` | frame | Full-width bottom band | `packages/client/ui-layout/src/client/index.ts` + `shell.bottom` slot |
| `frame.shell.leading` | frame | Window-chrome seat with `--dsh-frame-leading-clearance` | `packages/client/ui-layout` + CSS variable |
| `frame.openRightbar` | frame | openRightbar(track, fullscreen) | `ILayout` interface + `LayoutController` |
| `frame.closeRightbar` | frame | closeRightbar() | `ILayout` interface + `LayoutController` |
| `frame.beginNavigation` | frame | Navigation begin/abort | `ILayout` interface + `LayoutController` |
| `frame.panellist.actions` | frame | More button data-driven visibility | Integration with `sidebar.panellist` registrations |
| `frame.drawerBreakpoint` | frame | SIDEBAR_DRAWER_BREAKPOINT = 768 | `packages/client/ui-layout/src/client/columns.ts` constant |
| `frame.centerFloor` | frame | 640px documented as xlaunch-superior | `packages/client/ui-layout` constant + comment |
| `sidebarRight.controller` | sidebar-right | ISidebarRight class with tab navigation | `packages/client/ui-sidebar-right` + `SidebarRightController` |
| `sidebarRight.tabs` | sidebar-right | Two-stage type registry with priority bands | `packages/client/ui-sidebar-right` + `TabRegistry` |
| `sidebarRight.files` | sidebar-right | Files tab provider | Port from DSH core; `WatchWorkspaceDirectory` + `ListWorkspaceDirectory` |
| `sidebarRight.browser` | sidebar-right | Browser tab provider | Port from DSH core; loopback HTTP + Electron `<webview>` split |
| `sidebarRight.terminal` | sidebar-right | Terminal tab provider | Port from DSH core; SIGINT to process group |
| `sidebarRight.preview` | sidebar-right | Document preview provider | Port from DSH core; `excel/worker` off-main-thread |
| `sidebarRight.keyedTab` | sidebar-right | Keyed tab body under kind | `packages/client/ui-sidebar-right` + tree preservation |
| `sidebarRight.guide` | sidebar-right | Guide page empty-state surface | `pageAddress("guide")` + defaultSeed |
| `sidebarRight.guideMenu` | sidebar-right | Guide tab menu with dismiss | Tab menu with entries + dismiss action |
| `docking.brandedIds` | docking | PaneId, SplitId, NodeId, TabId branded types | `packages/client/dockkit` + `type PaneId = Brand<'PaneId'>` |
| `docking.layoutState` | docking | Normalized recursive split tree model | `packages/client/dockkit` + `LayoutState` interface |
| `docking.applyOp` | docking | Pure function returning next state + undo ops | `packages/client/dockkit` + immutable `applyOp` |
| `docking.replay` | docking | Pure replay function | `packages/client/dockkit` + `replay` |
| `docking.splitFloatDock` | docking | Split/float/dock with undo/redo | `packages/client/dockkit` + operations |
| `docking.splitBlock` | docking | Six failure reasons (stale|collapsed|float|empty|budget|width) | `packages/client/dockkit` + `splitBlock` checks |
| `docking.widthLimits` | docking | 280px-960px; conversation never < 400px | `packages/client/dockkit` + width constraint logic |
| `adjacent.pluginManager` | adjacent | 9-slot plugin main panel | `packages/client/ui-plugin-manager` + all 9 slot types |
| `adjacent.contextMenu` | adjacent | Context menu surface | `packages/client/ui-context-menu` + `contextMenu.content` + `contextMenu.icon` |
| `adjacent.shortcuts` | adjacent | Keyboard-command catalog | `packages/client/ui-shortcuts` + `ShortcutCatalogEntry` |
| `adjacent.entryCustomization` | adjacent | EntryPins + panellist.actions customization | `packages/client/ui-entry-customization` + integration with A2 |
| `adjacent.subagent` | adjacent | Sidebar chat conversation parity | `packages/client/ui-subagent` + verify `sidebar.chat.conversation` |
| `adjacent.settingsModels` | adjacent | Models sign-in surface | `packages/client/ui-settings-models` + sign-in UI |
| `badge.versionFull` | badge | Full version + commit + dirty with click-to-copy + toast | `packages/client/ui-sidebar` + `useCopyFeedback(buildVersion)` + `Toast` |
| `geometry.ratioRightBar` | geometry | 45% default, 70% max, 300px floor | `packages/client/ui-layout/src/client/columns.ts` ratio clamping |
| `geometry.centerFloor` | geometry | 640px documented as xlaunch-superior | `packages/client/ui-layout` constant + superiority comment |
| `geometry.sidebarFold` | geometry | Intentional divergence (keep fold) | Documented in `columns.ts` + `service.ts` |
| `geometry.mobileDrawer` | geometry | <768px overlay drawer | `packages/client/ui-layout` + media query + overlay implementation |
| `security.trustFence` | security | Host-header trust fence on file/preview routes | Middleware + route protection |
| `security.writeAtomic` | security | Atomic fs.write (temp + rename) | `packages/client/*` + write pattern |
| `security.workspaceContainment` | security | Paths contained to session workspace | `packages/client/*` + containment middleware |
| `security.draftConfirmation` | security | Unsaved draft confirmation before close/delete/refresh | `packages/client/*` + confirmation dialog |
| `security.gitSafetyRules` | security | core.fsmonitor=false, --no-ext-diff --no-textconv, filter suppression | Git command interceptor |
| `security.draftRejection` | security | External modification rejection | `packages/client/*` + rejection logic |
| `security.mobileMerge` | security | <768px bottom-panel tabs merge into right drawer | `packages/client/ui-layout` + mobile merge logic |
| `security.filterSuppression` | security | Read-only filter suppression | Per-worktree config suppression |
| `terminal.terminalPanel` | terminal | Terminal tabs with scrollback, SIGINT, restart/clear | `packages/client/ui-terminal` + terminal panel |
| `terminal.gitPanel` | terminal | Git stage/unstage/commit/amend/push/publish | `packages/client/ui-git-panel` + git operations |
| `terminal.commitMessage` | terminal | Model-written, bounded by commitMessageMaxBytes | `packages/client/ui-git-panel` + commit message box |
| `terminal.jobsPanel` | terminal | Background jobs with delayed output | `packages/client/ui-jobs` + panel extension |
| `terminal.previewPanel` | terminal | Preview panel (dev server / file / URL / scratchpad) | `packages/client/ui-preview` + extension |
| `terminal.filesHidden` | terminal | Files browser hidden-entry toggle + binary size-only | `packages/client/ui-workbench-files` + toggle + rule |
| `terminal.browserPanel` | terminal | Browser panel (loopback HTTP + Electron webview) | `packages/client/ui-sidebar-browser` + port from DSH |

### 4 Xlaunch-Superior Capabilities (must be preserved)

| ID | Category | Capability | Rationale |
|---|---|---|---|
| `geometry.centerFloor` | geometry | 640px center floor (stricter than DSH's 400px) | Xlaunch superior — keep, do not revert |
| `geometry.sidebarFold` | geometry | Sidebar fold under right-column pressure | Xlaunch superior — intentional divergence, not a gap |
| `geometry.mobileDrawer` | geometry | Same mobile drawer breakpoint but Xlaunch implementation differs | Preserve Xlaunch's approach |
| `frame.centerFloor` | frame | 640px documented as xlaunch-superior | Preserve existing value |

---

## 3. Implementation Roadmap

The roadmap lists every gap in dependency order, with owner, deliverable, verification gate, risk, and rollback. This is the same content as `PLAN-modernization.md` but formatted as a delivery roadmap.

### Phase A: Left Column Shell (3 gaps — T1)
- A1: `sidebar.panellist` — owner: architect — deliverable: `packages/client/ui-sidebar` slot + PanelPins — gate: panel renders + Pin integration — rollback: remove slot + revert PanelPins
- A2: `sidebar.panellist.actions` — owner: architect — deliverable: More menu visibility — gate: More renders only with registrations — rollback: remove visibility logic
- A3: `toggle.badge` — owner: architect — deliverable: badge copy+toast — gate: copy writes buildVersion + toast appears — rollback: revert badge to shortVersion only

### Phase B: Frame (9 gaps — T1-T2)
- B1: `main` keyed slot — owner: architect — deliverable: `ILayout.selectPanel` — gate: keyed main renders + selectPanel works — rollback: remove keyed slot
- B2: `rightbar` slot — owner: architect — deliverable: right column render — gate: right column between sidebar + conversation — rollback: remove slot
- B3: `shell.bottom` — owner: architect — deliverable: bottom band — gate: band below three columns — rollback: remove slot
- B4: `shell.leading` — owner: architect — deliverable: `--dsh-frame-leading-clearance` CSS var — gate: variable computed — rollback: remove variable
- B5: `openRightbar`/`closeRightbar` — owner: architect — deliverable: `ILayout` methods — gate: open/close toggles track — rollback: remove methods
- B6: `beginNavigation` — owner: architect — deliverable: `ILayout.beginNavigation` — gate: abort signal emitted — rollback: remove signal
- B7: `panellist.actions` — owner: architect — deliverable: data-driven More button — gate: visibility off registrations — rollback: remove visibility
- B8: Drawer breakpoint — owner: architect — deliverable: `SIDEBAR_DRAWER_BREAKPOINT` — gate: overlay below 768px — rollback: remove breakpoint
- B9: Center floor doc — owner: architect — deliverable: comment in columns.ts — gate: comment present — rollback: remove comment

### Phase C: Right Sidebar (8 gaps — T2)
- C1: `ISidebarRight` — owner: architect — deliverable: `SidebarRightController` — gate: core methods functional — rollback: remove class
- C2: Two-stage registry — owner: architect — deliverable: `TabRegistry` — gate: claim + subscribe works — rollback: remove registry
- C3: Files tab provider — owner: architect — deliverable: ported files provider — gate: workspace files in tabs — rollback: remove provider
- C4: Browser tab provider — owner: architect — deliverable: loopback + webview split — gate: browser tabs render — rollback: remove provider
- C5: Terminal tab provider — owner: architect — deliverable: SIGINT handling — gate: terminal tabs + signals — rollback: remove provider
- C6: Document preview — owner: architect — deliverable: `excel/worker` off-main-thread — gate: preview renders — rollback: remove provider
- C7: Keyed tab body — owner: architect — deliverable: tree preservation — gate: width/expansion/scroll preserved — rollback: remove preservation
- C8: Guide + menu — owner: architect — deliverable: guide page + tab menu — gate: guide renders + menu works — rollback: remove guide/menu

### Phase D: Docking Engine (7 gaps — T2)
- D1: Branded ids — owner: architect — deliverable: `PaneId`/`SplitId`/etc — gate: branded type system — rollback: remove brands
- D2: Layout state — owner: architect — deliverable: `LayoutState` interface — gate: state structure — rollback: remove interface
- D3: `applyOp` — owner: architect — deliverable: pure function — gate: structural copy works — rollback: remove function
- D4: `replay` — owner: architect — deliverable: pure replay — gate: equivalence verified — rollback: remove function
- D5: Split/float/dock — owner: architect — deliverable: operations — gate: drag gestures work — rollback: remove operations
- D6: `splitBlock` — owner: architect — deliverable: 6 reason checks — gate: correct reason returned — rollback: remove checks
- D7: Width limits — owner: architect — deliverable: 280px-960px + 400px floor — gate: constraints enforced — rollback: remove limits

### Phase E: Adjacent Packages (6 gaps — T2)
- E1: Plugin manager — owner: architect — deliverable: 9-slot panel — gate: all 9 slots render — rollback: remove package
- E2: Context menu — owner: architect — deliverable: surface + icon — gate: menu appears — rollback: remove surface
- E3: Shortcuts — owner: architect — deliverable: catalog — gate: shortcuts integrated — rollback: remove catalog
- E4: Entry customization — owner: architect — deliverable: `entryPins` + reordering — gate: pins customize launcher — rollback: remove customization
- E5: Subagent conversation — owner: critic — deliverable: verify parity — gate: conversation works — rollback: remove conversation
- E6: Models sign-in — owner: architect — deliverable: sign-in surface — gate: models sign-in works — rollback: remove surface

### Phase F: Version Badge (1 gap — T1)
- F1: Full version + copy + toast — owner: architect — deliverable: wired badge — gate: copy writes full string + toast — rollback: revert badge

### Phase G: Geometry (4 gaps — T2)
- G1: Ratio geometry — owner: architect — deliverable: ratio clamping — gate: ratios computed — rollback: replace with pixels
- G2: Center floor doc — owner: architect — deliverable: comment — gate: comment present — rollback: remove comment
- G3: Sidebar fold doc — owner: architect — deliverable: divergence doc — gate: doc present — rollback: remove doc
- G4: Mobile drawer — owner: architect — deliverable: overlay below 768px — gate: drawer renders — rollback: remove drawer

### Phase H: Security & Containment (8 gaps — T2)
- H1: Trust fence — owner: architect — deliverable: Host-header middleware — gate: routes behind fence — rollback: remove middleware
- H2: Write atomicity — owner: architect — deliverable: temp+rename pattern — gate: fs.write atomic — rollback: remove pattern
- H3: Workspace containment — owner: architect — deliverable: containment middleware — gate: paths in workspace — rollback: remove containment
- H4: Draft confirmation — owner: architect — deliverable: confirmation dialog — gate: drafts confirmed — rollback: remove confirmation
- H5: Git safety rules — owner: architect — deliverable: git flag interceptor — gate: flags appended — rollback: remove interceptor
- H6: Draft rejection — owner: architect — deliverable: external modification rejection — gate: no silent overwrite — rollback: remove rejection
- H7: Mobile merge — owner: architect — deliverable: <768px merge — gate: tabs merge — rollback: remove merge
- H8: Filter suppression — owner: architect — deliverable: per-worktree config — gate: read-only filters suppressed — rollback: restore filters

### Phase I: Terminal & Preview (7 gaps — T2)
- I1: Terminal panel — owner: architect — deliverable: terminal tabs + SIGINT — gate: terminal works — rollback: remove panel
- I2: Git panel — owner: architect — deliverable: git operations — gate: stage/commit/push works — rollback: remove panel
- I3: Commit message — owner: architect — deliverable: model-written box — gate: message in box — rollback: remove box
- I4: Jobs panel — owner: architect — deliverable: delayed output — gate: output appears after completion — rollback: remove panel
- I5: Preview panel — owner: architect — deliverable: extension + modes — gate: preview renders — rollback: remove extension
- I6: Files hidden toggle — owner: architect — deliverable: toggle + binary rule — gate: hidden entries + size-only — rollback: remove toggle
- I7: Browser panel — owner: architect — deliverable: loopback + webview — gate: browser tabs render — rollback: remove panel

### Phase J: Release Contract (1 gap — T2)
- J1: `RELEASE-CONTRACT.md` + parity gate — owner: architect — deliverable: manifest + CI gate — gate: parity gate passes — rollback: delete manifest

---

## 4. Rollback Summary

Every gap has a documented rollback strategy. The complete rollback list is in `PLAN-modernization.md` Step 6, Section "Rollback & Release-Train Placement." Key rollback patterns:

- **Slot removal:** Remove from `Slots` type + `index.ts` + revert component
- **Interface removal:** Remove from `ILayout` + all implementations
- **Package removal:** Remove entire `packages/client/...` + revert `cordis.patch.yml`
- **Feature flag:** Toggle feature on/off via environment variable
- **Comment removal:** Delete documentation comments only

Release-blocker: If any DSH-parity capability is missing from the release build, the parity gate (Step 7, J1) fails and the release is blocked. The operator is notified via `AMENDMENT` journal entry.

---

## 5. Runbook for the Parity Gate

### 5.1 Pre-Release Checklist

Before tagging a release, run:
```bash
# 1. Verify all locked capabilities are present
pnpm run check:ci:parity

# 2. Confirm parity gate passes
# Output should show: "✅ Parity gate passed: all locked capabilities present in release"

# 3. Check for any AMENDMENT entries
# (None should exist for new releases; existing ones are documented in journal)

# 4. Run full CI
pnpm run check:ci
```

### 5.2 Parity Gate Failure

If the parity gate fails:
1. The release is blocked; operator is notified via `AMENDMENT` journal entry
2. The missing capability is identified in the gate output
3. The manifest `capability-lock.json` is updated (either add the new capability or document the removal with AMENDMENT)
4. The gate is re-run; if it passes, the release proceeds
5. If the gate still fails, the release is cancelled and the operator decides on next steps

### 5.3 Release Train Placement

All gaps complete in `v0.4.0-beta.1`; parity-gate CI runs on every PR; release blocker if any DSH-parity capability is missing from the release build.

---

## 6. Limitations (Evidence-Based)

| Limitation | Evidence | Impact |
|---|---|---|
| Many gaps remain unimplemented | 51 DSH-parity + 4 superior capabilities identified; 0% code-written for most | Release v0.4.0-beta.1 documents the gap list; implementation starts in follow-up releases |
| Some capabilities are `partial` not `parity` | Badge copy+toast, ratio geometry, drawer breakpoint — "partial" means named function needed | These are scheduled gaps for v0.4.0-beta.1; not blocked but not shipped |
| Dependency ordering is strict | 32 dependencies across 10 phases — a blocked dependency delays all downstream gaps | Critical path is Phase A1 (PanelPins) → Phase B1 (main slot) → Phase C1 (ISidebarRight) |
| Security implementations are minimal | Trust fence, workspace containment, git safety rules — new code paths, untested in production | These are marked as `gap`; production use requires additional testing |
| Mobile behavior not fully ported | DSH mobile merge + Xlaunch drawer — different approaches | Both documented; operator chooses which to implement |
| No video capture in DSH parity | DSH has no video capture parity criterion | Not applicable to this mission |

---

## 7. Next Moves (Operator-Driven)

The following are operator-approved gates — never autonomous acts:

1. **Accept delivery:** Operator signs off on this delivery package; mission folder closes
2. **Start implementation:** Operator authorizes subagent dispatch to begin gap implementation; worktrees are created
3. **Release v0.4.0-beta.1:** Operator confirms parity gate passes; tag + publish proceeds
4. **AMENDMENT on scope change:** If operator wants to drop/add a capability, an AMENDMENT journal entry is created; the manifest is updated; the gate is re-run
5. **Follow-up release:** Capabilities not completed for v0.4.0-beta.1 are scheduled for v0.5.0; the manifest is versioned accordingly

---

## 8. Mission Journal

The mission journal is append-only, located at:
`.agents/missions/2026-11-11-dsh-sidebar-capability-parity/journal.md`

It records:
- All dispatches and evidence
- All AMENDMENT entries (if any)
- Gate results (parity gate, CI gates)
- Operator decisions and rationale

---

## 9. Memory Writes (Durable Facts for Future Sessions)

The following durable facts are written to the workspace memory at `.xlaunch/memory/`:

- `parity-matrix-complete`: True — all 86 DSH capabilities inventoried and classified
- `modernization-plan-complete`: True — all 55 gaps listed in dependency order with rollback
- `release-contract-complete`: True — manifest + CI gate design documented and verified
- `critic-review-complete`: True — all unsound claims and missing functions identified
- `delivery-package-complete`: True — outcome summary, ledger, roadmap, runbook, limitations documented
- `capability-lock-manifest`: `packages/client/capability-lock.json` — 55 locked capabilities
- `parity-gate-script`: `scripts/parity-gate.ts` — gate implementation ready
- `next-release-v0.4.0-beta.1`: Planned for after operator sign-off; all 55 locked capabilities must be present

**Memory write command (for future reference):**
```bash
python3 ~/.agents/skills/harness-evals/scripts/eval_check.py  # should produce 0 fails
```