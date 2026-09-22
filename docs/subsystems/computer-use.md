# Computer Use

Computer Use lets the agent see the desktop and drive the pointer and the keyboard of the machine the harness runs on. `ctx.computerUse` owns the capability; `ctx.computerUseController` exposes its state to Settings over Typert Remote.

It is off until a person turns it on, in the `computer-use` settings section. While on, the `computer` tool is registered; while off, the tool does not exist, so a model cannot even ask. Every action that touches the pointer or the keyboard goes through the approval seam unless the person switched that off as well; looking at the screen never asks.

## Consent belongs to the operating system

The tool refuses to act without the operating system's consent. On macOS a capture without Screen Recording shows only the wallpaper and an input event without Accessibility is dropped, both silently, so consent is asked of the system before every call instead of being inferred from a result.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxcomputeruse--computeruse"></a>

### `ctx.computerUse` — `ComputerUse`

The Computer Use service. Registered as `ctx.computerUse`.

```ts cordis-catalog
/**
 * Report where Computer Use stands, asking the system for its consent.
 * @param signal - cancels the consent probe.
 * @returns the status.
 */
async status(signal?: AbortSignal): Promise<ComputerUseStatus>
```

Source: [`packages/computer/computer-use/src/index.ts`](../../packages/computer/computer-use/src/index.ts)

<a id="ctxcomputerusecontroller--computerusecontroller"></a>

### `ctx.computerUseController` — `ComputerUseController`

Host service backing the generated `ctx.remote.computerUse` namespace.

```ts cordis-catalog
/**
 * Report platform support, the switches, whether the tool is registered, and
 * the operating system's consent answers.
 * @param signal - caller lifetime; cancels the consent probe.
 * @returns the status.
 * @throws RemoteError `computer-use/unavailable` when no engine is composed.
 */
@Remote async status(signal: AbortSignal): Promise<ComputerUseStatusValue>
```

Source: [`packages/api/capabilities-controller/src/computer-use.ts`](../../packages/api/capabilities-controller/src/computer-use.ts)

<a id="computer-use-events"></a>

### `computer-use/*` events

<a id="computer-usechange--emit"></a>

#### `computer-use/change` — emit

Computer Use was switched, or its tool was registered or withdrawn.

```ts cordis-catalog
/**
 * Computer Use was switched, or its tool was registered or withdrawn.
 * @mode emit
 */
'computer-use/change'(): void
```

Source: [`packages/computer/computer-use/src/types.ts`](../../packages/computer/computer-use/src/types.ts)
<!-- END GENERATED cordis-surface -->
