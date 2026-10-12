---
description: "Host manager for deployments and maintainers steering the MCP servers a person adds in settings: one mounted @xlaunch/mcp-client per enabled entry of the mcp-servers settings section."
kind: "package-reference"
---

# @xlaunch/mcp-servers

## Summary

This package owns the user's MCP server list end to end on the Host: it registers the `mcp-servers` settings section, mounts one `@xlaunch/mcp-client` per enabled entry, remounts on every committed change, and disposes a server — unregistering its tools — when its entry is disabled, changed, or removed. The `xlaunch-base` bundle mounts it dormant, so every base-backed profile (`web`, `sdk`, `acp`) is steerable from one settings document; `sdk-minimal` deliberately omits it. Each connected server's tools ride the system prompt exactly as `@xlaunch/mcp-client` prices them; with an empty section nothing is mounted and nothing is paid.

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

Base-backed profiles already mount this package, so steering is a settings document away. In the Web app, the Settings → MCP Servers page writes the section; in the `sdk` and `acp` profiles, add a `mcp-servers:` section to `$XLAUNCH_HOME/settings.yaml` — the file provider hot-reloads, so servers mount, remount, and dispose without a restart.

### The settings section

```yaml
mcp-servers:
  servers:
    - enabled: true
      connection:
        transport: stdio
        serverName: github
        command: npx
        args: ['-y', '@modelcontextprotocol/server-github']

    - enabled: false
      connection:
        transport: streamable-http
        serverName: web
        url: http://localhost:3000/mcp
```

| Field | Default | Meaning |
|---|---|---|
| `servers` | `[]` | One entry per server, in the order the user listed them |
| `servers[].enabled` | `true` | Whether the server mounts; `false` keeps the entry in the document while nothing is mounted for it |
| `servers[].connection` | required | One `@xlaunch/mcp-client` configuration, validated by that plugin's own schema — see [its field table](../mcp-client/README.md#use-this-package) |

#### Upgrading from 0.2.0-beta.3

Release 0.2.0-beta.3 stored each `servers` member as a bare `@xlaunch/mcp-client` configuration, with no `enabled`/`connection` wrapper. The section schema still admits that shape and normalizes every bare entry to an enabled entry with the same connection, so an upgraded document mounts exactly the servers it listed. The stored document itself is rewritten in the current shape the next time any surface writes the section (the Web page, or a hand edit that is saved back); until then the wrap runs on every read.

Server names must be unique across the list; a duplicate refuses the write that introduced it. A composition row can still mount a server the deployment always wants — this service manages only the section, so the two never fight over one instance, and a row-mounted server's status reports are ignored rather than listed.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry: mounts the controller service |
| [`src/mcp-servers.ts`](src/mcp-servers.ts) | The controller: section installation, reconciliation, mounts, status Remote |
| [`src/types.ts`](src/types.ts) | Client-safe wire vocabulary and the `mcp-servers/change` event |
| — | No runtime invariant companion is published; mount state is observable through the `mcpServers` Remote and the tool registry, and the reconciliation invariant (one mount per enabled entry) is pinned by this package's tests. |

### Reconciliation

The controller installs its section through `settings.installSection`, so a composition `base` layer, the user document, and schema defaults resolve in the established order. Every committed change runs one reconciliation pass over the resolved list, keyed by `serverName`: a managed server whose serialized entry — connection and enabled flag together — is unchanged keeps its connection; a changed or toggled one is disposed and, when enabled, mounted again; a removed one is disposed. Disposal is asynchronous (`@xlaunch/mcp-client` quiesces in-flight work), and the service's own teardown disposes every mount.

### Status reporting

The controller listens to `mcp-client/status` and mirrors the latest transition of each managed server into the `mcpServers` Remote's `status()`, emitting `mcp-servers/change` on every move so pushed invalidations reach the browser without polling. Disabled entries are reported with the `stopped`/`disabled` reason so a settings surface can keep their rows reachable; a mount that fails at start reports `stopped`/`mount-failed` from the failed mount itself rather than a healthy-looking placeholder.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [MCP client bridge](../mcp-client/README.md) — the per-server plugin this service mounts: transports, reconnect policy, tool naming.
- [Settings capability](../../settings/settings/README.md) — the `installSection` layering this manager registers through.
- [Generated configuration catalog](../../../docs/config-catalog.md) — every accepted settings field and its source declaration.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the `@xlaunch/mcp-client` instances it mounts and disposes; the manager registers no prompt section or tool schema of its own.

#### KV Cache effect

No direct invalidation; the mounted bridge owns every request-prefix change, and a reconciliation that remounts a server replaces its tools exactly as that plugin's re-sync does.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Connection values are stored in clear in the settings document** — the `env` and `headers` values are `role('secret')` fields, so every redacted settings view (every wire surface) withholds them and enumerates their positions; the Host document itself and the plugin's mounted connection read the real values. A redacted view is therefore not a backup: a surface can replace a value but never read it back. The section's list writes are per-element path edits for exactly this reason — adding, removing, or toggling one server restates no other entry, so a write born from a redacted view cannot store empty maps over the values it never received.
- **`enabled` is a settings-level fact** — a cordis.yml row of `@xlaunch/mcp-client` itself has no `enabled` field; deployment-mounted servers are toggled by patching the row, not through this section.
- **Remount is dispose-then-mount** — toggling or editing an enabled entry drops its live connection and tools before the replacement connects; there is no overlapping-generation handoff.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

- The section shape pairs `enabled` with a `connection` wrapper so the entry schema stays `@xlaunch/mcp-client`'s own union verbatim; flattening the connection fields into the entry would fork that schema.
- A future add/edit surface for the `sdk` and `acp` profiles would need a write path into the settings document other than the Web page or hand editing.

</details>
