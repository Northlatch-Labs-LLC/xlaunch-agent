# MCP

The MCP subsystem attaches external Model Context Protocol servers to the harness so their tools work like any native tool. `@xlaunch/mcp-client` is the bridge: with one configuration entry per server, the model can call that server's tools under stable names such as `mcp__github__create_issue`. Only tools are bridged; MCP resources and prompts are not supported.

Nothing ships enabled, so a deployment opts in. The main cost is the tokens those tool definitions add to every request, and a slow or crashed server can delay startup or leave its tools failing until it recovers. The `mcp-client/*` events report each supervised connection's status transitions.

## Servers a person adds

`ctx.mcpServersController` — mounted by the `@xlaunch/mcp-servers` row the base bundle carries — is the host owner of the `mcp-servers` settings section: the list of servers a person added in Settings (the Web MCP Servers page) or wrote into the settings document directly (`sdk`, `acp`). It keeps one mounted `@xlaunch/mcp-client` instance per enabled entry in step with that section. A composition row can still mount a server the deployment always wants; this service manages only the section, so the two can never fight over one instance.

Reconciliation is by value: an entry whose connection and enable flag are unchanged keeps its connection, a changed or toggled one is remounted, a removed or disabled one is disposed, which unregisters its tools. The `mcp-servers/*` events report that reconciliation to the client.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxmcpserverscontroller--mcpserverscontroller"></a>

### `ctx.mcpServersController` — `McpServersController`

Host service backing the generated `ctx.remote.mcpServers` namespace.

```ts cordis-catalog
/**
 * Report every configured server with its live connection state, including
 * the disabled ones a toggle must stay reachable through.
 * @returns the servers in their configured order.
 */
@Remote // The promise is the RPC contract; the body itself is synchronous. status(): Promise<McpServersStatusValue>
```

Source: [`packages/mcp/mcp-servers/src/mcp-servers.ts`](../../packages/mcp/mcp-servers/src/mcp-servers.ts)

<a id="mcp-client-events"></a>

### `mcp-client/*` events

<a id="mcp-clientstatus--emit"></a>

#### `mcp-client/status` — emit

One MCP server's connection changed state. Emitted on the context the server was mounted on, for management surfaces; nothing in the bridge itself depends on a listener.

```ts cordis-catalog
/**
 * One MCP server's connection changed state. Emitted on the context the
 * server was mounted on, for management surfaces; nothing in the bridge
 * itself depends on a listener.
 * @param serverName - the server's configured namespace.
 * @param status - where its supervised connection stands now.
 * @mode emit
 */
'mcp-client/status'(serverName: string, status: ConnectionStatus): void
```

Source: [`packages/mcp/mcp-client/src/index.ts`](../../packages/mcp/mcp-client/src/index.ts)

<a id="mcp-servers-events"></a>

### `mcp-servers/*` events

<a id="mcp-serverschange--emit"></a>

#### `mcp-servers/change` — emit

The set of managed MCP servers, or the state of one of them, changed. An unfiltered invalidation: consumers read the status again.

```ts cordis-catalog
/**
 * The set of managed MCP servers, or the state of one of them, changed.
 * An unfiltered invalidation: consumers read the status again.
 * @mode emit
 */
'mcp-servers/change'(): void
```

Source: [`packages/mcp/mcp-servers/src/types.ts`](../../packages/mcp/mcp-servers/src/types.ts)
<!-- END GENERATED cordis-surface -->
