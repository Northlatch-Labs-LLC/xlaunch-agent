# Hooks

The Hooks subsystem runs a person's own commands at the harness's extension points. `ctx.hooksController` is the host owner of the `hooks` settings section, which holds the hook map in the same event-to-matcher-group shape a Claude Code `hooks.json` does, and keeps one mounted `@xlaunch/hooks-claude-code` bridge in step with it.

The bridge parses its configuration once, at load, so a change remounts it. An empty map mounts nothing: no bridge runs, and no listener sits on the tool and prompt extension points for nothing.

The `hooks/*` events report the bridge's lifecycle to the client so the Settings page can show which hooks are mounted and whether the last remount succeeded.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxhookscontroller--hookscontroller"></a>

### `ctx.hooksController` — `HooksController`

Host service backing the generated `ctx.remote.hooks` namespace.

```ts cordis-catalog
/**
 * Report the events that can carry hooks, the configured groups, and whether
 * the bridge that runs them is mounted.
 * @returns the hook configuration and the bridge state.
 */
@Remote // The promise is the RPC contract; the body itself is synchronous. status(): Promise<HooksStatusValue>
```

Source: [`packages/api/capabilities-controller/src/hooks.ts`](../../packages/api/capabilities-controller/src/hooks.ts)

<a id="hooks-events"></a>

### `hooks/*` events

<a id="hookschange--emit"></a>

#### `hooks/change` — emit

The hook configuration or the state of the hook bridge changed.

```ts cordis-catalog
/**
 * The hook configuration or the state of the hook bridge changed.
 * @mode emit
 */
'hooks/change'(): void
```

Source: [`packages/api/capabilities-controller/src/types.ts`](../../packages/api/capabilities-controller/src/types.ts)
<!-- END GENERATED cordis-surface -->
