---
description: "MCP Servers settings page: the server list a person steers, its enable toggles, live connection state, and the add form, over the mcp-servers settings section and the mcpServers Remote."
kind: "package-reference"
---

# @xlaunch/client-ui-settings-mcp

## Summary

This package registers the Settings → MCP Servers page: one row per configured server with its transport, connection target, live connection phase, an enable toggle that mounts or unmounts the server without deleting its configuration, and the form that adds a server over stdio or Streamable HTTP. Reads ride the Host's `mcpServers` Remote (pushed `mcp-servers/change` invalidations refresh it); writes go through the `mcp-servers` settings scope. The whole plugin mounts only when the Host serves the `mcpServers` namespace — a deployment without the manager registers no trace of the page.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The `xlaunch-web-app` bundle mounts this page; nothing to do. Open Settings → MCP Servers to add a server, read what each connection is doing, or switch one off. Toggling a server off keeps its row and its connection configuration in the settings document while nothing is mounted for it; removing a server disposes its connection and unregisters its tools.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | Plugin entry: dictionaries, the section registration, the invalidation wiring |
| [`src/client/mcp-servers-controller.ts`](src/client/mcp-servers-controller.ts) | Section state: the status read, the list writes, the toggle |
| [`src/client/section-ops.ts`](src/client/section-ops.ts) | The write grammar: the per-element list ops every write is built from |
| [`src/client/McpServersSection.tsx`](src/client/McpServersSection.tsx) | The section component: rows, toggles, add form |
| — | No runtime invariant companion is published; the page is presentation over the settings scope and the manager's Remote, whose contracts their own packages pin. |

### State and writes

The controller joins two sources by server name: the status read (every configured server with its live phase, including disabled ones) and the settings scope's resolved section (the enable state each toggle reflects). The list is stored as the user layer of the section, so a write never turns Host defaults into stored overrides. Every write is a per-element path edit against the stored list — an add appends one element, a remove splices one out, a toggle sets that entry's `enabled` field — so no write restates another entry, and the env and header values a redacted view withholds from this page cannot be overwritten by a write born from that view. The write's own outcome is what the controller reports: a refused add, remove, or toggle names the server and the action, a stale revision names the conflict, and a transport failure blames the connection — the form keeps its input across a refused add. An entry whose stored form the view withheld whole (nothing this page could restate) is reported as a failure naming the remedy — remove it and add it again — instead of being rewritten blind.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Managed MCP servers manager](../../mcp/mcp-servers/README.md) — the Host service this page steers and the settings section it owns.
- [MCP client bridge](../../mcp/mcp-client/README.md) — what a mounted server costs per request and how its tools are named.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the settings writes it submits: the page renders no model-facing content, and a mounted server's tool schemas belong to the manager and its bridge.

#### KV Cache effect

No direct invalidation; enabling, disabling, or editing a server changes the tool roster of later sessions through the mounted bridge, which owns any request-prefix effect.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Added entries store env and header values in plain** — the form writes what was typed into the settings document, where the values are local-file data rather than credential references. The section schema declares those values `role('secret')`: every settings view this page reads is redacted, so the values are withheld from the page after the add, and the per-element writes above are what keeps a later toggle or removal from overwriting them.
- **No edit of an existing connection** — changing a server's command or URL means removing and re-adding it, or editing the settings document; the page edits only the list, the toggles, and new entries.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
