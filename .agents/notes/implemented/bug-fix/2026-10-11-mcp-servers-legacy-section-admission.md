# Agent Note: The mcp-servers section admits its bare-entry past and mounts from detached configs

Status: implemented

## Problem

Release 0.2.0-beta.3 persisted the `mcp-servers` settings section as one bare `@xlaunch/mcp-client` configuration per server. The wrapped grammar that replaced it admitted such a document — schemastery keeps unknown keys and defaults `enabled` — but resolved every entry without a `connection`, so the manager's validate hook threw `TypeError` during section install: the controller's fiber died, `status()` reported no servers, and `settings.update` refused the unregistered namespace. Upgrading the product silently deleted every configured MCP server, and the user could not repair the section in-session.

The upgrade fixture also exposed a second, older defect: a mount handed the deep-frozen resolved section value straight to `ctx.plugin()`, whose runtime validates plugin config through the mcp-client schema — a schema whose dict resolver normalizes in place. Any server whose `env` or `headers` carried values therefore failed schema validation on the frozen record, the fiber never started, and the row reported a perpetual `connecting` with no surface showing why.

## Decision

The section schema is a union of two entries: the current wrapped entry with a required `connection`, then a legacy admission that normalizes a bare configuration to an enabled entry with that connection. A document stored by 0.2.0-beta.3 reads and mounts exactly the servers it listed; the stored document upgrades to the wrapped shape the next time any surface writes the section, and until then the wrap runs on every resolve. Entries are required, so a `null` list member fails the schema instead of reaching the manager's validation half-typed. Mounting hands the plugin a detached copy of the connection, keeping the frozen section value read-only for the settings plane while the plugin runtime normalizes its own config. The package README documents the upgrade path, and the spec boots a real legacy-shaped document over the in-memory provider to pin the mounts.

## Alternatives considered

- **Persist the migrated document once at registration.** The controller could read the raw user layer through `describe()` and write the wrapped shape back on boot, completing the migration without a per-read wrap. Lost because a read-only provider (or a boot-time write racing the user's first write) turns a clean upgrade into a failure mode, and because turning resolved values into stored overrides would mark schema defaults as user-set — the UI deliberately avoids that.
- **Normalize in the controller instead of the schema** (`source()` wrapping plus a tolerant validate hook). No transform in the served schema, but every future consumer of the section would have to remember the bare-entry shape, and the resolved value the wire serves would still carry credentials under unknown keys outside the redactor's view. Lost to one home for the grammar.
- **Reuse the bare `Config` schema as the entry** (no wrapper admission). That is the shipped 0.2.0-beta.3 behavior; it is the defect.

## Consequences

An upgrade keeps the user's servers mounted with no manual repair, and the schema remains the single place the section's grammar lives. The cost: the section schema now contains a transform, which serializes to clients as callback source and reconstructs through `new Function` during rehydration; the wrap only executes for legacy-shaped values, and the client's schema validation reaches the current-shape branch first, but a browser deployment with a `new Function`-blocking CSP will not admit legacy entries client-side — the Host's admission is unaffected. `connection` became required inside the wrapped entry, so a connection-less entry now fails the schema loudly where it previously resolved to an unmountable half-entry.

## Testing

`packages/mcp/mcp-servers/tests/mcp-servers.spec.ts` pins the normalization of a legacy document (schema resolve, mixed documents, refused junk entries), a full boot over a stored legacy document with both transports mounting, the wrapped shape a committed write stores, and the env-carrying mount that fails against the frozen record without the detached config.
