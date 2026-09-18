# Agent Note: One harness home resolver

Status: implemented

## Problem

The harness had two inconsistent conventions for "where does Xlaunch user data live":

- `@xlaunch/home` resolved `configured ?? $XLAUNCH_HOME ?? ~/.xlaunch`.
- `@xlaunch/home-paths` shipped a **second** `resolveXlaunchHome` with the same precedence plus tilde expansion — a near-duplicate of `xlaunch-home` that no gate flagged because the two lived in different packages and had already drifted (only one expanded tildes).

Two resolvers for the same cross-cutting fact meant there was no single home policy.

## Decision

One resolver owns the harness home, in `@xlaunch/home-paths`, single-root:

```
explicit configured path  >  $XLAUNCH_HOME  >  ~/.xlaunch
```

An empty or whitespace-only `$XLAUNCH_HOME` is treated as unset; otherwise `resolve('')` would silently place the home at the current working directory. The harness keeps all user data under one root; there is no XDG config/data/cache split. `xlaunchHomePath(...segments)` joins deployment-owned children onto that root, and `xlaunch-app-boot` exposes it to Loader `!!js` config expressions before mounting entries, so shipped compositions derive `sessions` and `storages` without copying the resolver. `xlaunchHomeDisplay()` names a resolved root symbolically for user-facing paths — `~/.xlaunch` for the default home, `$XLAUNCH_HOME` for any configured home — so the user-global `AGENTS.md` label never leaks an absolute machine path. It replaces agent-instructions's bespoke default-vs-`$XLAUNCH_HOME` check.

`@xlaunch/home` is deleted. Home-owning providers and boot packages import `resolveXlaunchHome` from `xlaunch-home-paths`; composition bundles contain only the resolved configuration rows.

`xlaunch-telemetry` and its separate home policy are absent under the [SDK project toolchain removal](../../archived/simplification/2026-08-11-remove-sdk-project-toolchain.md), leaving this resolver as the sole home policy.

## Alternatives considered

**Leave the two `resolveXlaunchHome` copies in place.** They had already drifted (one expands tildes, one didn't) and encode the same cross-cutting fact twice. Consolidation is the point of the `util/` layer; a duplicate resolver is a latent divergence bug.

**Adopt XDG (honor `$XDG_CONFIG_HOME`, or split config/data/cache into separate trees).** Considered and dropped in favor of one obvious root. A single `$XLAUNCH_HOME || ~/.xlaunch` ground truth matches `~/.claude` / `~/.aws`, needs no per-kind reclassification of every `~/.xlaunch` consumer, and leaves no resolver asymmetry to reconcile.

## Consequences

- One home fact, one resolver. `xlaunch-home-paths` is the sole owner; the `util/` group loses the `home` package.
