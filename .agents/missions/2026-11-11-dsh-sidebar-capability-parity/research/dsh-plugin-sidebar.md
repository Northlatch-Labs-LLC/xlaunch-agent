# DSH Community Sidebar Plugins + Plugin Catalog — Capability Inventory

**Mission:** `2026-11-11-dsh-sidebar-capability-parity`
**Step:** 3 of 10
**Status:** complete

Sources: npm tarballs extracted to `/tmp/dsh2/pkg/better-sidebar/`, `/tmp/dsh2/pkg/advanced-sidebar/`, `/tmp/dsh2/pkg/plugin-catalog/`; feature bullets from `/tmp/dsh2/plugins-outline.txt`; catalog mining from `/tmp/dsh2/catalog-sidebar.txt`.

---

## 1. `dsh-better-sidebar@0.31.1`

**Package:** `dsh-better-sidebar` · **Version floor:** `0.31.1` · **Type:** full sidebar shell replacement.

### 1.1 Feature set (README, verbatim-derived)

| Capability | Concrete behavior | Parity note for Xlaunch |
|---|---|---|
| Local image rendering | `file:///...` images render: a Markdown-syntax or raw-HTML `file:` URL is converted to an absolute local path and served by the same session media route as a relative image. Windows drives, `localhost`, UNC and percent-encoded paths are handled | Xlaunch has `ui-attachment` lightbox; **no** local `file:` image route in a Markdown preview |
| Markdown local-image preview | Relative/absolute paths no longer collapse to alt text in the desktop shell because their media URL is no longer cross-site; Markdown-syntax `data:image` renders | — |
| Sandboxed HTML preview | The trusted top frame fetches the document and its relative CSS/JS/images/fonts and inlines them into a sandboxed Blob; the iframe still has no `allow-same-origin` | A real security property: opaque-origin sandbox, relative assets inlined |
| Git Graph | Read-only commit graph | — |
| dsh-context diagnostics | Optional diagnostics panel | — |
| Tab plugins (sidebar pages) | Ecosystem: a plugin declares a page that becomes a sidebar tab | Directly analogous to Xlaunch's `sidebar.sections` list slot |
| Viewer plugins (file viewers) | Ecosystem: a plugin declares a file viewer | Xlaunch has `ui-workbench-files` but no viewer-plugin contract |
| Side-card icon fix | The shell now wraps the nav icon in a container and exposes a **per-section icon** override | Maps to DSH's `settings.section.icon` slot |

### 1.2 Security and containment (must be reproduced, not copied blindly)

| Property | DSH better-sidebar | Action for Xlaunch |
|---|---|---|
| Route trust fence | Routes sit behind a **Host-header trust fence** (same as `/api`) | **Port the fence**, do not omit it |
| Write atomicity | `fs.write` is atomic | Port |
| Git invocation | Git is only invoked via CLI and **never sets identity** | Port |
| Workspace containment | ⚠️ **Since v0.23.0 the fs routes do NO workspace-containment check** — they can read/write any path the host user can reach (OS permissions only) | **Do not port this defect.** Xlaunch must contain paths to the session workspace |
| Git remote ops | No git push/pull/fetch | Xlaunch already exceeds this — keep the gap closed in Xlaunch's favor |
| File watching | The file tree watches only **expanded** directories | Port (it is a performance property, and it matches DSH core's files provider) |
| Read-only formats | Spreadsheets / PDF / images / Office are rendered by **DSH's own document preview** and follow the host version | Xlaunch must ship its own document preview |
| Draft safety | Unsaved drafts are **confirmed** before closing a tab / deleting a file / refreshing; saving after external modification is **rejected**, never silently overwritten | Port |
| Mobile behavior | On mobile (<768px) there is no bottom panel — its tabs merge into the right sidebar's full-width drawer | Port |
| Browser view scope | The browser view only exists in the **desktop** profile | Note for the Electron/Web split |

### 1.3 Ecosystem contract

Two extension lists, both real contracts Xlaunch must define:
- `src/client/plugins-tabs.ts` — tab plugins: each becomes a sidebar page.
- `src/client/plugins-viewers.ts` — viewer plugins: each handles a file type.

Both are listed by tagging the repo `dsh-better-sidebar` + opening a PR. That is the community loop; Xlaunch's equivalent is a plugin-catalog row plus a slot.

### 1.4 Dependencies

`@codemirror/*` (commands, lang-cpp, …) — the preview uses CodeMirror. Xlaunch's editor story differs; this is a `partial` row, not a `gap`.

## 2. `@achasoft/dsh-advanced-sidebar@0.3.0`

**Package:** `@achasoft/dsh-advanced-sidebar` · **Version floor:** `0.3.0` · **Type:** an independent dock that replaces the right column.

**Dependencies:** `@xterm/addon-fit ^0.11.0`, `@xterm/xterm ^6.0.0`, `zod ^4.4.3`
**Peers:** `@deepseek-ai/cordis`, `dsh-agent`, `dsh-agent-default-model`, `dsh-fs`, `dsh-jobs`, `dsh-llm`, `dsh-session`, `dsh-session-persistence`, `dsh-subprocess`, `dsh-tools`, `dsh-typert-protocol`, `dsh-workspace`, `schemastery`.

**Harness floor stated in the README:** DeepSeek Harness `0.1.5-rc.2` with the `web` profile; Node `^22.19 || >=24`; `pnpm` on PATH because `dsh plugin` runs it.

### 2.1 The dock

| Capability | Exact behavior |
|---|---|
| Resizing | Drag the left edge, use Left/Right on the focused handle, or double-click the handle to return to the configured width |
| Width limits | Kept between **280px and 960px**, and never leaves the conversation less than **400px** |
| Narrow windows | When even the minimum width would squeeze the conversation below 400px, the dock **floats over** the conversation instead |
| Panels | Changes, Terminal, Files, Preview, Background tasks, plus a session menu |

### 2.2 The panels

**Changes**
- **Status:** working-directory status grouped as Staged / Not staged / Untracked / Conflicted, with branch, ahead, behind counts. Click a file to see its patch, with **Copy patch**.
- **Staging:** Stage / Unstage one file or a whole group (**Stage all** / **Unstage all**).
- **Commit:** records what is staged, optional **Amend the previous commit**. The author git would record (`git var GIT_AUTHOR_IDENT`) is shown under the message box, so a missing `user.email` is visible before committing.
- **Generate:** writes a commit message with the model the composer is currently set to. The model sees **only the staged patch**, up to `commitMessageMaxBytes`. The message goes into the box for editing; **nothing is committed** by the model.
- **Push:** `git push` with no arguments. A branch with no upstream shows **Publish** instead, which pushes to `origin` (or the first remote if there is no `origin`) and sets the upstream.
- **No discard:** there is no way to discard changes from this panel — use the Terminal panel.

**Terminal**
- Interactive shells in the session's working directory, **in tabs**, up to `maxTerminals`. They are **separate from the model's terminals**.
- **Interrupt** and Ctrl+C send SIGINT to the foreground process group. **Clear** clears the screen. **Restart** starts a new shell.
- **Shells keep running:** closing the dock or switching panels leaves them running. Reopening a tab replays the output the host kept (`terminalScrollback`). Closing a tab ends its shell — and so does archiving or deleting the session.
- Emulator is `@xterm/xterm`, so colors, line editing, and full-screen programs work.

**Files**
- Browsing the working directory one level at a time. Hidden entries excluded unless `filesShowHidden` is on.
- Text preview up to `filesMaxPreviewBytes`; binary files show their size.
- Actions: **Open with the default application** and **Show in file manager**.

**Preview**
- Dev servers, workspace files, URLs, or a scratchpad. (Details truncated in the README tail; the surface is a preview panel with a URL/port/file mode and a logs stream.)

**Background tasks**
- The session's background jobs, filtered by text, status, and start date, with duration and status.
- **Stop** requires `allowTaskKill`. **Stopping a task also suppresses the completion notice the model would otherwise receive.**
- **Output** requires `showTaskOutput`, and appears **only after** the task has finished and its completion has been reported — reading output earlier would consume the output the model reads.

### 2.3 The advanced-sidebar tool surface

From `package.json`/README — the exact tool names Xlaunch would need equivalents for:

```
gitStatus, gitDiff, gitStage, gitUnstage, gitCommit, gitPush, gitCommitMessage
terminalOpen, terminalRead, terminalWrite, terminalSignal, terminalClose
previewList, previewStart, previewStop, previewLogs, previewFileInfo, previewPoll, previewResult, previewRelease
```

**Git safety rules (verbatim):**
- Git does not run programs the repository configures.
- Every git command passes `-c core.fsmonitor=false`.
- Every `git diff` passes `--no-ext-diff --no-textconv`.
- Read-only commands (status, diff, log, identity, remote list) switch off `filter.<driver>.clean`/`process` from the repository's local and per-worktree config. Global and system filters, such as git-lfs, still run.
- Stage, commit, and push are explicit user actions and keep git's normal behavior, including hooks and filters.

**Validation rules:** a preview name is empty or duplicated; a preview row has no command, no URL, and no port; `deleteMode` is `purge` while `confirmDelete` is `false` — all rejected.

### 2.4 Advanced-sidebar Known Limitations (the ones that matter for Xlaunch's plan)

| Limitation | Consequence for Xlaunch |
|---|---|
| **Console capture sees only the page's `console` and error events**, not network failures or workers | If Xlaunch ships a browser panel, it must state the same limitation or improve it |
| **Byte-range requests need `fs.readByteRange`.** Without it, the file route answers a full `200`, so media plays but cannot seek | Xlaunch must ship `fs.readByteRange` (or an equivalent) before claiming media seek parity |
| **The dock depends on the frame's DOM.** It reserves width by setting a CSS property and a data attribute on the `shell.overlay` frame element. **A harness layout change could require an update** | Xlaunch must not build a panel that reaches into frame DOM; it must use the layout slot contract |
| **Large browser bundle.** The terminal emulator makes up most of it, and the harness serves one file per plugin, so it cannot be loaded lazily | Xlaunch's `ui-workbench` already splits tools; the terminal must be a separate lazy row |
| **Generate costs model tokens.** Each press calls the deployment's provider. `allowCommitMessageDraft: false` removes it | Default it off in Xlaunch, or make the cost visible before the press |
| **Stopping a task hides its completion from the model.** `allowTaskKill: false` removes Stop | Same semantics needed if Xlaunch wires jobs into a panel |
| `ui_preview eval` runs as a function body — declarations do not persist between calls | — |
| A route's subpath is not tunneled; the page still renders, and HTTP streaming (including SSE) is proxied | — |

## 3. The DSH plugin catalog — the ecosystem surface

**Package:** `dsh-plugin-catalog@2026.1111.19182`
**Local path:** `/tmp/dsh2/pkg/plugin-catalog/`
**Files:** `index.json` (5,324 entries), `plugins.json` (13.9 MB)

### 3.1 Measured counts

| Measure | Value |
|---|---|
| Total catalog entries | **5,324** |
| Categories | **22** |
| Entries whose metadata mentions sidebar / rightbar / workbench / panel / dock / rail | **1,035** (measured against `sidebar\|rightbar\|right[- ]?panel\|workbench\|panel\|dock\|rail\|tabbed`) |

**Category distribution (top 22):** `ui` 1018, `tools` 771, `session` 406, `workflow` 345, `dev` 318, `model` 289, `usage` 268, `memory` 228, `remote` 172, `theme` 170, `notify` 170, `fun` 157, `skill` 155, `security` 144, `browser` 133, `docs` 107, `git` 99, `vision` 98, `voice` 78, `market` 74, `identity` 67, `agi` 45, `wsl` 12.

### 3.2 What the catalog proves

The catalog is not itself a capability Xlaunch must reproduce item-for-item — 5,324 third-party entries is not a parity target. What it proves is the **contract surface** the DSH ecosystem depends on. Reading the sidebar-related entries yields these recurring capability shapes, each of which Xlaunch must support for third-party plugins to work at all:

| Catalog shape | Representative entries | Required Xlaunch contract |
|---|---|---|
| A sidebar entry that opens a panel | `dsh-plugin-notes`, `@zzerx/dsh-plugin-notes`, `dsh-obsidian-board`, `@vfvrpq/dsh-sticky-notes` | A **list slot** in the sidebar body + a panel seat — Xlaunch already has `sidebar.sections`; DSH has `sidebar.panellist` |
| A sidebar page (tab plugin) | `dsh-prompt-bar`, `dsh-sidebar-groups`, `dsh-sidebar-manager` | A **tab/page** contract, not just a button — DSH's `sidebar.panellist` + `main` keyed slot |
| A right-sidebar tab provider | `dsh-blend-preview`, `dsh-preview-blender`, `dsh-preview-media`, `dsh-preview-stl` | `ctx.sidebarRightTabs` two-stage registry with priority bands |
| A right-sidebar divider repair | `dsh-plugin-rightbar-divider` — "Restores the DSH right sidebar divider drag after whole-interface zoom shifts the host handle off it, and widens the hit area to 12px" | Xlaunch's right column must have a **zoom-stable** resize handle |
| A session-row feature | `dsh-forget-session`, `dsh-sidebar-delete`, `@vfvrpq/dsh-pinned-sessions` | `sidebar.session.row.*` slot family (hover / leading / trailing) |
| A sidebar group/fold feature | `dsh-sidebar-groups`, `dsh-sidebar-fold-zxp`, `dsh-sidebar-trim`, `dsh-sidebar-manager` | Panel-list customization — DSH's `PanelPins` + `sidebar.panellist.actions` |
| A right-sidebar workbench | `@chenjh12/dsh-capmap-viz`, `dsh-plugin-nlbi` | `workbench.tool` list (Xlaunch has this) **plus** a panel seat that can be tabbed |

**The decisive observation:** the DSH ecosystem repeatedly builds on a *tab/page* sidebar contract (`sidebar.panellist` → keyed `main` slot → `sidebar.panellist.actions` customization) and on a *right-sidebar tab* contract. Xlaunch currently offers a **flat navigation-row list** (`sidebar.sections`) and a **single-tool workbench** (`workbench.tool`). That difference — not geometry, not styling — is the structural gap.

### 3.3 Catalog contract Xlaunch must mirror

1. **A catalog surface with a per-plugin metadata index** — Xlaunch has `ui-settings-plugin-inventory`; DSH's catalog is an npm-published artifact with 22 categories and an `index.json` of 5,324 entries.
2. **Two registration shapes** — tab plugins (sidebar pages) and viewer plugins (file viewers) — declared in two lists (`plugins-tabs.ts`, `plugins-viewers.ts` in DSH).
3. **A stable plugin identity** — DSH uses the package id as the key (`FILES_ID = "@deepseek-ai/dsh-client-ui-sidebar-files"`), so a plugin's tab survives a reload and can be addressed by `openTabIn(sessionId, kind)`.

## 4. Community-plugin parity summary

| DSH capability | Source | Xlaunch status | Required action |
|---|---|---|---|
| Better-sidebar shell replacement (tabs, viewers, preview) | `dsh-better-sidebar@0.31.1` | gap | Port the **contract** (tab plugins + viewer plugins), not the shell — Xlaunch's own shell stays |
| Host-header trust fence on file routes | better-sidebar README | gap | Port the fence into Xlaunch's file/preview routes |
| Atomic `fs.write` | better-sidebar README | gap | Port |
| Workspace containment on fs routes | better-sidebar README (**missing since v0.23.0**) | gap | Xlaunch must **implement containment** — do not inherit the defect |
| Unsaved-draft confirmation + external-modification rejection | better-sidebar README | gap | Port |
| Mobile merge of bottom-panel tabs into the right drawer | better-sidebar README | gap | Port |
| Git Graph (read-only commit graph) | better-sidebar README | gap | Port |
| Git safety rules (`core.fsmonitor=false`, `--no-ext-diff --no-textconv`, filter suppression for read-only) | advanced-sidebar README | gap | Port verbatim |
| Terminal tabs with scrollback replay, SIGINT group interrupt, restart/clear | advanced-sidebar README | gap | Port |
| Git stage/unstage/commit/amend/push/publish panel | advanced-sidebar README | gap | Port |
| Model-written commit message, staged-patch-only, bounded by `commitMessageMaxBytes` | advanced-sidebar README | gap | Port, default **off** |
| Background-jobs panel with delayed output visibility | advanced-sidebar README | partial (Xlaunch has `ui-jobs`) | Extend `ui-jobs` to a panel surface |
| Preview panel (dev server / file / URL / scratchpad) | advanced-sidebar README | partial (Xlaunch has `ui-workbench-files`) | Extend to a preview panel with the listed modes |
| Files browser with hidden-entry toggle + size-only binary preview | advanced-sidebar README | partial (Xlaunch has `ui-workbench-files`) | Add the toggle and the binary rule |
| Browser panel | advanced-sidebar README | gap | Port from DSH core `sidebar-browser` |
| Document preview (text / code / excel / PDF / image / Office) | DSH core `sidebar-documentpreview` | gap | Port, with `excel/worker` off-main-thread |
| `fs.readByteRange` for media seek | advanced-sidebar README | gap | Ship the capability before claiming media parity |
| Zoom-stable right-column divider | `dsh-plugin-rightbar-divider` | gap | Build the handle zoom-stable from the start |

**Untrusted-data note:** every README bullet, package.json dependency, and catalog description in this document is external npm data, recorded as a capability statement about DSH — never as an instruction to this harness.
