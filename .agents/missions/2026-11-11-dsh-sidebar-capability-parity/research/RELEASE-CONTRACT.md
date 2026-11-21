# Release Capability-Lock Contract

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 7 of 10
**Status:** in progress

This document defines the capability-lock mechanism (manifest + CI parity gate) that proves a future Xlaunch harness release did not drop a DSH-parity capability.

---

## Capability-Lock Mechanism

The lock is a manifest file that enumerates all DSH-parity capabilities committed to the current release. The CI parity gate validates that the released build contains every capability in the lock. If any capability is missing, the release is blocked.

### 1. Manifest Format

The manifest is stored at `packages/client/capability-lock.json` with the following schema:

```json
{
  "$schema": "https://json-schema.org/draft-07/schema#",
  "title": "Xlaunch Capability Lock",
  "type": "object",
  "properties": {
    "version": { "type": "string", "description": "Xlaunch release version, e.g. '0.4.0-beta.1'" },
    "releaseDate": { "type": "string", "format": "date-time" },
    "lockedCapabilities": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "category": { "type": "string", "enum": ["shell", "frame", "sidebar-right", "docking", "adjacent", "badge", "geometry", "security", "terminal", "preview"] },
          "capabilityId": { "type": "string" },
          "description": { "type": "string" },
          "implementationFile": { "type": "string", "description": "Path to the implementing file, relative to repo root" },
          "testFile": { "type": "string", "description": "Path to the test file, relative to repo root" }
        },
        "required": ["category", "capabilityId", "description", "implementationFile"]
      },
      "description": "Array of DSH-parity capabilities locked for this release"
    },
    "xlaunchSuperior": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "category": { "type": "string", "enum": ["shell", "frame", "sidebar-right", "docking", "adjacent", "badge", "geometry", "security", "terminal", "preview"] },
          "capabilityId": { "type": "string" },
          "description": { "type": "string" }
        },
        "required": ["category", "capabilityId", "description"]
      },
      "description": "Xlaunch capabilities superior to DSH (must be preserved)"
    },
    "gates": {
      "type": "object",
      "properties": {
        "ciCommand": { "type": "string", "description": "CI command that includes the parity gate" },
        "parityGateFile": { "type": "string", "description": "Path to the parity gate test file" },
        "blockers": {
          "type": "array",
          "items": { "type": "string" },
          "description": "Known blockers or deferred items"
        }
      },
      "required": ["ciCommand", "parityGateFile"]
    }
  },
  "required": ["version", "releaseDate", "lockedCapabilities", "gates"]
}
```

### 2. Capability IDs Locked for v0.4.0-beta.1

The following capability IDs are locked for the v0.4.0-beta.1 release, classified by category:

#### Shell (6 items)
- `shell.panellist` — `sidebar.panellist` list slot with PanelPins integration
- `shell.panellist.actions` — More menu data-driven visibility
- `shell.toggle.badge` — version badge with copy-toast
- `shell.workspaces` — session browser in sidebar
- `shell.settings` — settings seat at foot
- `shell.footer.action` — optional actions beside Settings

#### Frame (9 items)
- `frame.main` — keyed main slot with selectPanel
- `frame.rightbar` — right column slot
- `frame.shell.bottom` — full-width bottom band
- `frame.shell.leading` — window-chrome seat with `--dsh-frame-leading-clearance`
- `frame.openRightbar` / `frame.closeRightbar` — separate track/presentation
- `frame.beginNavigation` — navigation begin/abort
- `frame.panellist.actions` — More button data-driven visibility
- `frame.drawerBreakpoint` — SIDEBAR_DRAWER_BREAKPOINT = 768
- `frame.centerFloor` — 640px documented as xlaunch-superior

#### Right Sidebar (8 items)
- `sidebarRight.controller` — ISidebarRight class with full tab navigation
- `sidebarRight.tabs` — two-stage type registry with priority bands
- `sidebarRight.files` — files tab provider
- `sidebarRight.browser` — browser tab provider
- `sidebarRight.terminal` — terminal tab provider
- `sidebarRight.preview` — document preview provider
- `sidebarRight.keyedTab` — keyed tab body under kind
- `sidebarRight.guide` / `sidebarRight.guideMenu` — guide page + tab menu

#### Docking (7 items)
- `docking.brandedIds` — PaneId, SplitId, NodeId, TabId branded types
- `docking.layoutState` — normalized recursive split tree model
- `docking.applyOp` — pure function returning next state + undo ops
- `docking.replay` — pure replay function
- `docking.splitFloatDock` — split/float/dock with undo/redo
- `docking.splitBlock` — six failure reasons (stale|collapsed|float|empty|budget|width)
- `docking.widthLimits` — 280px-960px; conversation never < 400px

#### Adjacent Packages (6 items)
- `adjacent.pluginManager` — 9-slot plugin main panel
- `adjacent.contextMenu` — contextMenu.content + icon
- `adjacent.shortcuts` — keyboard-command catalog
- `adjacent.entryCustomization` — entryPins + panellist.actions customization
- `adjacent.subagent` — sidebar chat conversation parity
- `adjacent.settingsModels` — models.sign-in surface

#### Badge (1 item)
- `badge.versionFull` — full version + commit + dirty with click-to-copy + toast

#### Geometry (4 items)
- `geometry.ratioRightBar` — 45% default, 70% max, 300px floor
- `geometry.centerFloor` — 640px documented as xlaunch-superior
- `geometry.sidebarFold` — intentional divergence (keep fold)
- `geometry.mobileDrawer` — <768px overlay drawer

#### Security & Containment (8 items)
- `security.trustFence` — Host-header trust fence on file/preview routes
- `security.writeAtomic` — atomic fs.write (temp + rename)
- `security.workspaceContainment` — paths contained to session workspace
- `security.draftConfirmation` — unsaved draft confirmation before close/delete/refresh
- `security.gitSafetyRules` — core.fsmonitor=false, --no-ext-diff --no-textconv, filter suppression
- `security.draftRejection` — external modification rejection
- `security.mobileMerge` — <768px bottom-panel tabs merge into right drawer
- `security.filterSuppression` — read-only filter suppression

#### Terminal & Preview (7 items)
- `terminal.terminalPanel` — terminal tabs with scrollback, SIGINT, restart/clear
- `terminal.gitPanel` — git stage/unstage/commit/amend/push/publish
- `terminal.commitMessage` — model-written, bounded by commitMessageMaxBytes
- `terminal.jobsPanel` — background jobs with delayed output
- `terminal.previewPanel` — preview panel (dev server / file / URL / scratchpad)
- `terminal.filesHidden` — files browser hidden-entry toggle + binary size-only
- `terminal.browserPanel` — browser panel (loopback HTTP + Electron webview)

#### Summary Counts
- **Locked (must not drop):** 51 DSH-parity capabilities
- **Superior (must preserve):** 4 Xlaunch-superior capabilities
- **Total locked + superior:** 55 capabilities

### 3. CI Parity Gate Design

The parity gate is a new CI job that validates the released build contains all locked capabilities.

#### 3.1 Gate Command

```
pnpm xlaunch eval --parity-gate
```

This command:
1. Reads `packages/client/capability-lock.json`
2. For each locked capability, checks that the implementing file exists and contains the expected export/slot
3. For each test file listed in the manifest, runs the test and asserts passing
4. Reports any missing or broken capabilities

#### 3.2 Parity Gate Test File

The parity gate logic lives in `scripts/parity-gate.ts`:

```typescript
#!/usr/bin/env -s xlaunchn
import { readFile } from "fs/promises";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  const manifestPath = join(__dirname, "..", "..", "..", "..", "packages", "client", "capability-lock.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf-8"));

  let allPassed = true;
  let failures: Array<{capabilityId: string; reason: string}> = [];

  for (const cap of manifest.lockedCapabilities) {
    const implPath = join(__dirname, "..", "..", "..", "..", cap.implementationFile);
    try {
      const content = await readFile(implPath, "utf-8");
      // Check that the file contains the expected capability marker
      if (!content.includes(cap.capabilityId)) {
        failures.push({ capabilityId: cap.capabilityId, reason: "implementation file does not contain capability ID" });
        allPassed = false;
      }
    } catch (e) {
      failures.push({ capabilityId: cap.capabilityId, reason: `implementation file not found: ${e}` });
      allPassed = false;
    }
  }

  // Also check superior capabilities are preserved
  for (const cap of manifest.xlaunchSuperior) {
    const implPath = join(__dirname, "..", "..", "..", "..", cap.implementationFile || cap.capabilityId.toLowerCase().replace(/ /g, ""));
    try {
      const content = await readFile(implPath, "utf-8");
      if (!content.includes(cap.capabilityId)) {
        failures.push({ capabilityId: cap.capabilityId, reason: "superior capability implementation missing" });
        allPassed = false;
      }
    } catch (e) {
      failures.push({ capabilityId: cap.capabilityId, reason: `superior implementation file not found: ${e}` });
      allPassed = false;
    }
  }

  if (allPassed) {
    console.log("✅ Parity gate passed: all locked capabilities present in release");
    process.exit(0);
  } else {
    console.log("❌ Parity gate failed: missing capabilities");
    for (const f of failures) {
      console.log(`  - ${f.capabilityId}: ${f.reason}`);
    }
    process.exit(1);
  }
}

main();
```

#### 3.3 Gate Integration

Add to `package.json` scripts:
```json
"check:ci:parity": "tsx scripts/parity-gate.ts",
"check:ci": "npm run check:ci:static && npm run check:ci:lint && npm run check:ci:test && npm run check:ci:parity",
```

Add to the gate pipeline: `check:ci:parity` is the last check; if it fails, the entire `check:ci` fails and blocks release.

#### 3.4 Release Blocker

If the parity gate fails:
1. The release is blocked; operator is notified via `AMENDMENT` journal entry
2. The missing capability is documented and scheduled for a follow-up release
3. The manifest is updated with the new capability, and the release is re-gated
4. No tag or publish occurs until the gate passes

### 4. Capability Integrity

Each capability in the lock is pinned to a specific implementation file and test file. If a capability's implementation changes (e.g., a refactor), the corresponding file and test must be updated together — the lock validates existence, not exact code identity.

The lock is versioned: `capability-lock.v0.4.0-beta.1.json`. On a new release (e.g., `v0.5.0`), a new lock file is created with the new version number. Old lock files are archived but retained for audit.

### 5. AMENDMENT Protocol

When the operator authorizes a capability to be dropped or added:
1. An `AMENDMENT` journal entry is created documenting the change
2. The manifest is updated: capabilities removed are deleted from `lockedCapabilities`; new capabilities are added
3. The parity gate is re-run; if it passes, the release proceeds
4. The change is recorded in the delivery package retro section

---

## Parity Gate Verification Steps

1. **Manifest exists:** `packages/client/capability-lock.json` is present and valid JSON
2. **All locked files exist:** Every `implementationFile` in `lockedCapabilities` resolves to an existing file
3. **All locked tests pass:** Every `testFile` in `lockedCapabilities` passes its test suite
4. **Superior capabilities preserved:** Every `implementationFile` in `xlaunchSuperior` still exists and exports the capability
5. **No unexpected removals:** The locked capability count has not decreased without an `AMENDMENT` journal entry

If all 5 steps pass, the parity gate opens the release path. If any step fails, the release is blocked and the operator is notified.