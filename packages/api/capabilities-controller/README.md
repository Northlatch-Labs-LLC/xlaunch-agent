---
description: "Capability management Remotes: the Host side of the Settings pages for hooks, memory, the portal, subagent providers, and user commands."
kind: "package-reference"
---

# @xlaunch/api-capabilities-controller

## Summary

`xlaunch-api-capabilities-controller` mounts the Host-side Remote services behind the Settings pages that manage what the harness can do. Each capability — hooks, memory, the portal, subagent providers, and user commands — is its own service with its own Remote namespace; this entry mounts them together so a composition adds one row. The browser reads and writes each capability's settings through these Remotes instead of reaching into Host state directly. The user's MCP servers are not one of these capabilities: their manager ships as its own row (`@xlaunch/mcp-servers`) in the base bundle.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount the controller in a host composition that already serves the Typert RPC gateway; it injects `typert` and registers each capability controller under its Remote namespace. Each controller validates its settings section (`assertServiceableHooks`, `assertServiceablePortal`, `assertServiceableUserCommands`) before serving, so a broken settings document fails loud at the page that owns it. The generated [configuration catalog](../../../docs/config-catalog.md#xlaunchapi-capabilities-controller) lists the accepted settings fields.

-----

<a id="model-experience"></a>
## Model Experience

### Capability settings Remotes

#### What the model sees

The controller registers no prompt, tool, or event of its own. Settings a page writes through these `Remote` methods — a hook command, a user command — become model-visible only when the owning capability's Host plugin mounts them into a later session; this package never renders anything into a request.

#### Token effect

None. A settings change can alter what a later session's owning plugin contributes, but the controller itself adds no tokens to any model request.

#### KV Cache effect

The controller does not mutate request prefixes. Any effect a saved setting has on a session's prompt content belongs to the owning plugin in that session and can invalidate that session's provider cache reuse, not this package's dispatch.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits define when this controller is a poor fit. They are current package constraints, not a task backlog.

- **Reads and writes are Remote-shaped, not REST-shaped** — the controller serves Typert Remote methods for the composed Settings pages; it exposes no standalone HTTP surface of its own.
- **A capability page whose Host plugin is absent still renders its settings error** — serviceability assertions reject the section rather than silently serving a capability this composition does not mount.

<a id="dev-note"></a>
### Dev Note

**Runtime invariant:** No companion is published. The settings seams each own storage and update events; these Remote projections are exercised by their controllers' behavior specs.
