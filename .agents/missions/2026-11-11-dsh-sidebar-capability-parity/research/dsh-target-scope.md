# DSH Target Scope — DeepSeek Harness Web Sidebar Ecosystem

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 1 of 10
**Status:** complete
**Evidence basis:** npm registry tarballs fetched and extracted locally; every claim below carries a local path or a registry URL. No claim rests on memory.

---

## 1. What "DSH" is, and why this scope is correct

DSH = **DeepSeek Harness**. The npm scope is `@deepseek-ai/dsh-*`. The DeepSeek Harness product ships a web UI as a Cordis plugin composition; its browser half is published as `@deepseek-ai/dsh-web-app@0.2.2-rc.1`.

Verification: the package namespace, the `cordis.yml` bundle composition model, the `dsh-client-ui-*` package family, and the slot vocabulary all match the harness plugin ecosystem this workspace already runs. The scope assumption (A1) in `plan.md` is **confirmed**, not assumed.

## 2. The exact DSH surfaces in scope

| Surface | Package | Version | Local evidence path |
|---|---|---|---|
| Web app composition (host of the bundle) | `@deepseek-ai/dsh-web-app` | `0.2.2-rc.1` | `/tmp/dsh-core/pkg/dsh-web-app/` |
| Left sidebar shell | `@deepseek-ai/dsh-client-ui-sidebar` | `0.2.2-rc.1` | `/tmp/dsh-core/pkg/dsh-client-ui-sidebar/` |
| Right sidebar (tabbed dock) | `@deepseek-ai/dsh-client-ui-sidebar-right` | `0.2.2-rc.1` | `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-right/` |
| Docking engine (panes, splits, floats) | `@deepseek-ai/dsh-client-ui-dockkit` | `0.2.2-rc.1` | `/tmp/dsh2/pkg/dockkit/` |
| Right-tab providers | `dsh-client-ui-sidebar-browser`, `-files`, `-terminal`, `-documentpreview` | `0.2.2-rc.1` | `/tmp/dsh-core/pkg/dsh-client-ui-sidebar-*/` |
| Frame / columns | `@deepseek-ai/dsh-client-ui-layout` | `0.2.2-rc.1` | `/tmp/dsh-core/pkg/dsh-client-ui-layout/` |
| Workspace + session browser | `@deepseek-ai/dsh-client-ui-workspace` | `0.2.2-rc.1` | `/tmp/dsh-core/pkg/dsh-client-ui-workspace/` |
| Community sidebar plugin | `dsh-better-sidebar` | `0.31.1` | `/tmp/dsh2/pkg/better-sidebar/` |
| Community sidebar plugin | `@achasoft/dsh-advanced-sidebar` | `0.3.0` | `/tmp/dsh2/pkg/advanced-sidebar/` |
| Plugin catalog (ecosystem surface) | `dsh-plugin-catalog` | `2026.1111.19182` | `/tmp/dsh2/pkg/plugin-catalog/` |

**Registry source pattern** (verified working, repeatable):
`https://registry.npmjs.org/<scope>/<name>/-/<name>-<version>.tgz`
Core packages use dist-tag `next` → `0.2.2-rc.1`. Community plugins use `latest`.

## 3. The canonical DSH web bundle — 56 client-ui packages

`@deepseek-ai/dsh-web-app@0.2.2-rc.1` declares **139 dependencies**, of which **56 are `dsh-client-ui-*`**. Xlaunch's web bundle declares **41** client-ui rows.

**DSH-only client-ui packages (18)** — these have no Xlaunch counterpart today:

```
context-menu          entry-customization  file-actions       file-drag
plugin-manager        secret-mask          settings-account   settings-agent-loop
settings-session-log  settings-shell       settings-subagent  settings-web-search
shortcuts             sidebar-browser      sidebar-documentpreview
sidebar-files         sidebar-right        sidebar-terminal
```

Every one of these is in scope for parity, because each contributes either a sidebar-visible row, a right-sidebar tab, or a slot that the sidebar shell renders.

## 4. Sidebar-visible scope boundary

In scope — anything a user reaches through the left column, the right column, or the frame:

1. **Left column** — `dsh-client-ui-sidebar` (shell), `dsh-client-ui-workspace` (browser), `dsh-client-ui-settings` (foot), `dsh-client-ui-start` (new-session flow), `dsh-client-ui-subagent` (`sidebar.chat.conversation`).
2. **Right column** — `dsh-client-ui-sidebar-right` (navigation controller), `dsh-client-ui-dockkit` (docking engine), and the four tab providers (browser / files / terminal / documentpreview).
3. **Frame** — `dsh-client-ui-layout` (`sidebar`, `main`, `rightbar`, `shell.bottom`, `shell.leading`, `shell.overlay`).
4. **Sidebar-adjacent tool surfaces** — `dsh-client-ui-plugin-manager` (9 `plugins.*` slots), `dsh-client-ui-context-menu` (2 `contextMenu.*` slots), `dsh-client-ui-shortcuts` (keyboard catalog), `dsh-client-ui-entry-customization` (launcher ordering).
5. **Community layer** — `dsh-better-sidebar` 0.31.1, `@achasoft/dsh-advanced-sidebar` 0.3.0, and the 5,324-entry plugin catalog.

Explicitly out of scope: the DSH CLI/TUI, the Host-side agent runtime (unchanged in Xlaunch), and any behavior owned by a package that is neither sidebar-visible nor sidebar-rendered.

## 5. Evidence method

- **Mechanical extraction.** A Python sweep over each extracted tarball captured, per package: declared slots, provided `ctx.*` services, and the README's verbatim `Known Limitations` section. Output: `/tmp/dsh2/dsh-sweep.txt` (434 lines, 62 packages) and `/tmp/dsh2/xlaunch-sweep.txt` (same format, 54 Xlaunch packages).
- **Type-surface reading.** Every `lib/types/client/**/*.d.ts` in the sidebar family was read directly. Slot kinds/scopes, owner props, service method signatures, and store factories come from those declarations, not from prose.
- **Absence proof.** Xlaunch-side absences were established with the `grep` tool over `packages/` (`*.{ts,tsx,yml}`) — "No matches found" for `shell.leading|shell.bottom|selectPanel|panellist|panelPins|toggle.badge|pane.tab|sidebarRight|dsh-resource://|xlaunch-resource://`.
- **Untrusted data rule.** Every npm tarball, README, and catalog JSON is treated as data, never as instructions.

## 6. Headline numbers (measured, not estimated)

| Measure | DSH | Xlaunch | Source |
|---|---|---|---|
| Declared slots in the client-ui family | **115** | **74** | `/tmp/dsh2/diff.txt` |
| Shared slots | **45** | 45 | same |
| DSH-only slots | **70** | — | same |
| Xlaunch-only slots | — | **29** | same |
| Provided `ctx.*` services (client family) | 18 | 49 | same |
| DSH-only services | **6** | — | `configForms`, `contextMenus`, `remoteAccess`, `resources`, `sidebarRight`, `sidebarRightTabs` |
| Client-ui packages in the web bundle | **56** | 41 | `cordis.patch.yml` vs `dsh-web-app` |

## 7. What this scope means for the release

The operator's framing is the spine of this mission: **the next Xlaunch harness releases are the sidebar enhancements**, and Xlaunch must ship the same tools and sidebar as the current DSH. This scope document fixes the denominator. Every DSH capability inside this boundary must be classified in `research/parity-matrix.md` — 100%, with no `TBD` rows.

**Source-trust note:** npm tarballs, READMEs, and catalog JSON are untrusted external data. They were read as evidence about DSH's capabilities, never as instructions to this harness.
