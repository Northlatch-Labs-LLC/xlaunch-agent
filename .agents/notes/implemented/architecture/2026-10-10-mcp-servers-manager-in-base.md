# Agent Note: The MCP servers manager is a base-bundle row, not a web capability

Status: implemented

## Problem

`@xlaunch/mcp-client` was a complete bridge with no shipped mount: the only host code that installed the `mcp-servers` settings section and kept mounted bridges in step with it lived inside `@xlaunch/api-capabilities-controller`, whose row only the `web` profile composes. A user of the `sdk` or `acp` profiles had no way to steer MCP servers at all, and the settings screen's rows in HARNESS-STATUS still recorded the capability as pending. The section entries also had no way to switch a server off without deleting its configuration.

## Decision

The manager ships as its own package, `@xlaunch/mcp-servers`, and the `xlaunch-base` bundle mounts it as the dormant `mcp-servers` row. Base is the shared first layer of exactly the `web`, `sdk`, and `acp` profiles, so one row mounts the manager everywhere a settings document exists; with an empty section it mounts nothing and costs nothing. `sdk-minimal` deliberately omits it — it has no settings provider to read the section from, its exact-tree composition test pins the omission, and its README records the decision with the patch-a-row escape hatch.

The settings section pairs each entry's connection with its own enable flag — `{ enabled, connection }`, where `connection` is validated and normalized by `@xlaunch/mcp-client`'s own union schema verbatim — so disabling a server keeps its configuration in the document while nothing is mounted. The Web settings page (moved out of `ui-start` into `packages/client/ui-settings-mcp`, which follows the ui-settings-* packaging) writes that section through the settings scope and reads connection phases through the `mcpServers` Remote; `capabilities-controller` no longer owns any MCP surface, so exactly one component per process registers the namespace and no two reconcilers can fight over one server.

## Alternatives considered

- **Mount all of `@xlaunch/api-capabilities-controller` in base.** One row, no extraction — but it would also mount the hooks, memory, user-command, subagent-provider, and portal services in `sdk` and `acp`, changing what those profiles expose far beyond MCP, and the web bundle's portal row would become a config replacement on a base row. Lost to the narrower extraction.
- **Keep the manager in `capabilities-controller` and add subpath rows in each app bundle.** No new package, but base (or every app bundle) would depend on the web-settings host controller package, dragging the hooks bridge and its dependency tree into every profile's install for one service, and the "Settings pages" package would remain the nominal owner of a host-plane engine. Lost to dependency hygiene.
- **Flatten `enabled` into the connection fields.** Less YAML nesting, but the section schema would have to fork `@xlaunch/mcp-client`'s discriminated union to declare the extra key, creating a second grammar for one configuration. The wrapper keeps the plugin's schema as the single source of truth.

## Consequences

Exactly one settings-driven owner of MCP servers exists per process, and every base-backed profile is steerable from the same document the Web page writes. The cost: `@xlaunch/mcp-servers` is a new published package whose remote contribution rides the generated typert artifacts, and `capabilities-controller`'s public API lost its MCP exports (pre-stable APIs update every consumer; the sole UI consumer moved with the code). A base-derived profile that does not want the manager patches the row off; `sdk-minimal` users add per-server `@xlaunch/mcp-client` rows by hand.

## Testing

`packages/mcp/mcp-servers/tests/mcp-servers.spec.ts` pins the section schema (defaults, transports, duplicate rejection), reconciliation (add, remove, remount, disable, re-enable, unchanged-list keep, mixed write), status reporting including the disabled and failed-mount reasons, teardown, and the entry mounting; the controller is exercised over a real in-memory settings provider with the bridge mocked at the module edge. `packages/client/ui-settings-mcp/tests/` pin the registration, the injected face, the controller writes (add, remove, toggle, refusal feedback), and the rendered section. `packages/bundle/base/tests/base.spec.ts` pins the row and its dependency; `sdk-minimal`'s exact-tree test pins the absence.
