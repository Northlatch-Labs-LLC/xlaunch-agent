# Agent Note: Secret redaction descends into discriminated unions, and MCP connection values are secrets

Status: implemented

## Problem

The `mcp-client` connection schema declared no `role('secret')` field, so stdio `env` and Streamable HTTP `headers` values — bearer tokens, service credentials — rode every `describe({redactSecrets: true})` view verbatim, against the platform rule that every wire surface redacts. The package READMEs disclosed the leak as a known limitation.

Marking the values secret was not sufficient on its own: the redactor withholds a whole value whenever a secret is declared anywhere beneath a union, because it cannot tell which branch a value took. The connection schema is a discriminated union (stdio versus Streamable HTTP), so the blunt rule would have blanked the entire connection — server name, transport, command, URL — from every redacted view, and a UI rebuilding a section from that view would have deleted live configuration.

## Decision

The `env` and `headers` maps declare their values `role('secret')`: keys stay visible, values are removed field by field and enumerated as `{ path, set }` positions. The redactor now handles unions structurally — when exactly one member's structure admits the value, judged on the schema alone without running any resolver, the walk descends into that member, so a secret beneath a discriminated union is removed field by field while its siblings stay visible. A transform admits through the schema it wraps but is then withheld whole, because its output is the callback's shape and the walker cannot follow it. When zero or several members admit, the whole-value rule stands, so ambiguity can only over-withhold, never leak. The structural checks are relaxations of the resolvers' own throw conditions, which is what makes the single-candidate case sound: the branch a value really resolved through always admits, so the one admitting candidate is that branch.

The connection is the first schema this serves, and the guarantee is now stated where it is consumed: the settings README owns the redaction rule, the mcp-servers and mcp-client READMEs and the settings page copy state that values live in the Host document and are withheld from every view.

## Alternatives considered

- **Restructure the connection schema to hoist secret material out of the union.** A separate secret-material field would keep the walker's original rule untouched, but it would fork the plugin's cordis.yml grammar — every deployed `@xlaunch/mcp-client` row spells `env` and `headers` inline today — and the wrapper design (recorded in the mcp-servers manager note) exists precisely to avoid a second home for that grammar. Lost to compatibility.
- **Invoke member schemas as predicates during the walk.** Cheaper to write, but a schema call executes resolvers — defaults, and any transform callback — during a redaction read, a side effect a view must never have. Lost to the pure structural check.
- **Withhold the whole connection and teach the UI to live with it.** Safe on secrets, but it hides non-secret metadata the MCP page and document inspectors legitimately show, and it would leave every future discriminated union with the same cliff. Lost to the per-field rule.

## Consequences

Credentials no longer cross a wire surface, while the Host and the mounted plugin keep reading real values. The redactor's union rule now depends on structural admission staying a relaxation of resolver behavior: a future schemastery resolver that admits values a structural check rejects sends the walk to the whole-value rule (over-withholding, never leaking), but a resolver that accepts structurally-rejected shapes silently would be missed and must extend `structurallyAdmits`. Schemas whose secrets sit behind intersections or ambiguous unions are still withheld whole rather than proven safe, and the serialized schema still carries a secret field's default to clients — the settings README keeps `describeForWire()` as the deferred fail-closed boundary.

## Testing

`packages/settings/settings/tests/redact.spec.ts` pins the union descent (discriminated members, transform-through-union withheld whole, ambiguous members withheld whole, secretless unions untouched) beside the existing container and layer rules. `packages/mcp/mcp-servers/tests/mcp-servers.spec.ts` boots the section over real entries and asserts the redacted descriptor withholds `env` and `headers` values while keeping connection metadata, enumerates each removed value's path, and that the verbatim Host view still carries them.
