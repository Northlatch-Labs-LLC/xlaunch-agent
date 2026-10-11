# Xlaunch Agent — capability status

The single tracking list for what runs in this harness, what a user can drive,
and what each choice costs per request. Read from the live runtime (Settings →
Plugins → Plugin list), not from the source tree.

**Cost rule.** Mounting a host engine, a service or a UI panel costs **zero**
prompt tokens. Only a model-facing **tool schema** rides in the system prompt on
every request. That is why engines are enabled freely below while heavy tools
are quarantined in the `power` preset.

Last verified: 2026-09-19, against port 3088.

**Design benchmark:** ZCode (Z.ai). Their settings IA, by code weight:
`modelProvider 1188 · plugins 494 · usage 286 · skills 250 · mcp 262 · subagents 172 ·
commands 132 · hooks 120 · browser 88 · memory 73 · computerUse 28 · indexing 12`.
Their sidebar is navigation only — New Task, task list, a usage/plan card, profile,
settings. Xlaunch is ahead on agent presets, trajectory, workflows and the
self-modifying runtime, which ZCode has no equivalent for.

---

## 1. Model-facing tools — these cost tokens

Measured description bytes, one consistent method across all rows.

### Active in `standard` (what every session pays for)

| Tool | Bytes | Status |
|---|---:|---|
| tool-fs | 1,472 | ACTIVE |
| tool-subagent | 1,402 | ACTIVE |
| tool-subagent-control | 1,093 | ACTIVE |
| tool-jobs | 941 | ACTIVE |
| tool-bash | 881 | ACTIVE |
| tool-goal | 815 | ACTIVE |
| tool-workflow | 681 | ACTIVE |
| tool-fs-search | 576 | ACTIVE |
| tool-ask-user | 465 | ACTIVE |
| tool-skill | 235 | ACTIVE |
| tool-ralph | 228 | ACTIVE |
| tool-todo | 156 | ACTIVE |
| tool-web | 99 | ACTIVE |
| tool-browser | 607 | ACTIVE |
| schedule tools (3) | 215 | ACTIVE |
| **TOTAL** | **9,866** | after removing the duplicate editor and adding schedule + browser |

### Quarantined in `power` (opt in per session)

| Tool | Bytes | Status | Why not default |
|---|---:|---|---|
| tool-session-query | 1,703 | PENDING | Largest description in the catalog |
| tool-terminal | 1,306 | PENDING | Needs `apps/cli` dependency |
| tool-lsp | 424 | PENDING | Needs `apps/cli` dependency |

### Platform-gated (correctly off)

| Tool | Status |
|---|---|
| tool-pwsh | OFF — Windows only |
| tool-pwsh-persistent | OFF — Windows only |
| tool-bash-persistent | OFF — registers the same name as `tool-bash`; they are alternatives |

### Trust-gated

| Tool | Status |
|---|---|
| tool-cordis (7 `cordis_*` tools) | Mounted only in `cordis` / Creator mode. Evaluates model-written JavaScript against the live runtime — equals shell access. |

---

## 2. Disabled rows in the running harness

| Row | Status | Verdict |
|---|---|---|
| client-ui-schedule | ENABLED | Shipped with `schedule` + `time-context` |
| hmr | DISABLED | Correct — dev hot-reload only |
| skill-badge | DISABLED | Correct — one bundled sample skill |
| tool-pwsh | DISABLED | Correct — Windows only |
| pwsh-sandbox | DISABLED | Correct — Windows only |

---

## 3. Engines mounted, no user-facing control

The real gap. Each of these runs right now and only the model can drive it.

| Engine | Runs today | Control needed | Status |
|---|---|---|---|
| Schedule | Engine off (see §2) | Create / edit / delete a reminder | PENDING |
| Todos | `todo_write`, projection, Session tab | Add, edit, complete, filter, sort | PENDING |
| Goals | `goal` service, GoalBar | Create / edit form | PENDING |
| Subagents | spawn + fork, registry, `ui-subagent` | Launch one: preset + model + prompt | PENDING |
| Workflows | worker thread, `tool-workflow`, `ui-workflow-run` | Define and launch | PENDING |
| Ralph loop | `tool-ralph`, 64 rounds | Start / stop / watch | PENDING |
| Jobs | `jobsBySession`, header popover | Start a background job | PENDING |
| Credentials | `credentials` remote: describe / set / unset | A credentials screen — none exists | PENDING |
| Approvals | `ui-approval`, permission presets | Inbox + policy screen | PENDING |

---

## 4. Not installed — no row anywhere

| Package | Capability | Prompt cost when added | Status |
|---|---|---|---|
| mcp-client | MCP servers | Per connected server's tools | SHIPPED — mounted through the base bundle's `mcp-servers` manager row (dormant until the `mcp-servers:` settings section lists servers); the ACP protocol's per-session `mcpServers` also mounts it agent-scoped |
| webhook | Inbound triggers | 0 (host only) | PENDING |
| webhook-github | GitHub review automation | 0 (host only) | PENDING |
| hook-protocol | Hook protocol | 0 (host only) | PENDING |
| hooks-claude-code | Claude Code hooks | 0 (host only) | PENDING |
| hooks-codex | Codex hooks | 0 (host only) | PENDING |
| lsp + lsp-stdio | Language server | 0 (service; the tool is §1) | PENDING |
| tmux-context | tmux awareness | small prompt section | PENDING |
| web-search-perplexity | Alternate search provider | 0 (provider behind `tool-web`) | PENDING |
| code-runtime | PTC-mode SDK runtime | 0 (used by `ptc` preset) | PENDING |
| browser | Host Chromium seam + tool + controller + pane | 607 bytes (the tool only) | SHIPPED |

---

## 5. Settings sections

| Section | Status |
|---|---|
| General | SHIPPED |
| Models | SHIPPED |
| Plugins (config + inventory) | SHIPPED |
| Agent presets | SHIPPED |
| Appearance | Lives inside General |
| Browser Use | PENDING — engine shipped, settings screen not built |
| Computer Use | Blocked — no engine |
| Memory | PENDING |
| Subagents | PENDING |
| MCP Servers | SHIPPED — Settings → MCP Servers (ui-settings-mcp): list, add, remove, enable/disable, live connection phase; requires the `mcpServers` Remote, so it mounts wherever the manager does (all base-backed profiles) |
| Skills | PENDING — data is live in the Session tab |
| Commands | PENDING |
| Hooks | PENDING — needs §4 |
| Indexing | PENDING |
| Usage stats | PENDING — data is live in the Session tab |
| Onboard | PENDING |

---

## 6. Shipped this session

| Change | Evidence |
|---|---|
| **Editor conflict fixed** — `tool-str-replace-editor` removed from `standard` and `power` | `tool-fs.edit` already did exact-string replacement; two editors with different param names (`file_path`/`old_string` vs `path`/`old_str`) made the model blend schemas |
| **Conflict audit, all 21 tool packages** | One real conflict found (the one above). `path` vs `file_path` is a correct semantic split; duplicate tool names already throw at registration |
| **Schedule enabled** | 152 global plugins, `schedule` + `time-context` + `client-ui-schedule` all Enabled; 3 tools, 215 bytes |
| **`@xlaunch/browser`** | Host Chromium seam; launch/navigate/read/click/type/press/clickAt/typeText/frame verified against example.com |
| **`@xlaunch/tool-browser`** | One action-discriminated tool, 607 bytes, Enabled in `standard` |
| **`@xlaunch/api-browser-controller`** | Remote namespace `browser`; both faces build |
| **`@xlaunch/client-ui-browser`** | Browser View tab live on 3088: example.com rendered as a 1280×800 frame, 0 console errors |
| **Pane blockers fixed** | `zod` now inlines into the `api-remotes` bundle (0 `require`); controller no longer declares a browser half it does not have; `#private` members replaced with `private` because cordis calls services through a proxy |
| **Wordmark fixed** | It drew six glyphs — `X l u n c h`. The `a` was never there. Now seven, plus "Agent" subtitle |
| **Favicon fixed** | `apps/web/public/favicon.svg` was a purple `#6D28D9` square with a white X. Now the real mark, plus a 128×128 PNG and apple-touch-icon |
| **Typography matched to the web app** | JetBrains Mono body, Space Mono display, CJK fallbacks kept |
| `power` preset fixed: English name, loads clean | Settings → Agent presets, 0 "Failed to load" |
| Session tab (Tasks · Automations · Usage · Skills · Agent preset) | Live beside Chat and Trajectory |
| Archive panel | 8 archived sessions, each reopens |
| Rail reduced to navigation | Archive + Workspaces |

---

## 6b. Right-hand workbench — shipped 2026-09-19

| Piece | Evidence (fresh browser, port 3088) |
|---|---|
| Toggled right column | Conversation 1320px closed, 760px open, 1320px after close; width and open state persist in localStorage; drag handle resizes 360–1100px |
| `workbench.tool` slot | Any plugin adds a tool; the strip draws its button from the entry's id and label |
| Browser moved into it | No longer a View tab; first tool on the strip |
| Live view | 14 capture calls in 4s while open, 0 while closed; 14 KB JPEG frames |
| Follows the agent | Pane owner is the session id, the same owner `tool-browser` uses, so a page the agent opens appears with no operator input |

Not yet in the panel: Terminal, Files, VS Code, Diff, Session log, and opening
chat-clicked files there. The toggle lives in the session header, so the start
screen (no header) has no toggle yet.

## 7. Requested 2026-09-19 — not started

**Layout.** Conversation is centred with two empty side rails. Wanted: a right
rail holding Browser, Terminal, Finder, VS Code, Android Studio and Session log
as toggled panels; both rails collapsible so the conversation can go wide. The
Browser pane moves from a View tab into that right rail.

**Left rail.** New task, Search, Tasks, Projects, Automation, Plugin
marketplace, Archive, Workspaces.

**Settings.** General, Appearance, Models, Browser Use, Computer Use, Memory,
Subagents, Plugins, MCP Servers, Skills (import existing), Commands (write,
save, install), Hooks (add, legacy, predefined, Claude Code, OpenCode),
Indexing (new folders, repository), Usage stats, Onboard.

**Known defect.** Start-screen cards render an empty black square where each
icon belongs.

---

## 8. Engine survey for Settings (read from source, 2026-09-19)

What each requested section can stand on today. "Remote" means a browser-reachable
Typert namespace; without one a settings screen has nothing to read.

| Section | Engine | Mounted in web app | Remote | Read | Write |
|---|---|---|---|---|---|
| Skills | `@xlaunch/skill` + `skill-filesystem` | Yes, via presets | `skills/list` only | Lossy: drops source, provider, path; user-invocable only | None. No enable/disable exists; extra roots (`customSkillDirs`) are load-time config |
| Commands | `@xlaunch/commands` | Yes | `list`, `execute` | Yes | None. A command is a plugin closure; no on-disk format exists |
| MCP Servers | `@xlaunch/mcp-servers` (manages `@xlaunch/mcp-client`) | Yes — the `mcp-servers` row ships in the base bundle, so `web`, `sdk` and `acp` all carry it | `mcpServers`: `status()` | Yes — every configured server with its live phase, disabled ones included | The `mcp-servers:` settings section: Web page writes it; `sdk`/`acp` edit `settings.yaml` by hand (hot-reloaded) |
| Hooks | `hook-protocol`, `hooks-claude-code`, `hooks-codex` | No (CLI/ACP only) | None | None | None. Config is read once at load from an explicit `configPath`; understands the Claude Code settings shape, no discovery |
| Memory | `@xlaunch/agent-instructions` | Yes | None | None. Byte sizes live in `loadBaselineInstructionSet`, unexposed | None |
| Subagents | `@xlaunch/subagent` | Yes | `subagents`: `list`, `prompt`, `interruptByParent` | Live child sessions only | No definition catalog exists; agent presets are the named-agent engine |
| Usage stats | `token-meter`, `session-stats` projections | Yes | via session list | Cache-only: a session never opened has no numbers, which must read as "not measured", never 0 | n/a |
| Computer Use | none | — | — | — | — |

Host work required before the screens: a controller each for MCP, Hooks and
Memory; a widened `skills/list`; a persisted user-command engine.
