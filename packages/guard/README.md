---
description: "Package map for the guard family: the advisory repeat-tool reminder, the per-call tool-call timeout policy, and the untrusted-web-content trust guard, for users and maintainers choosing or composing the guards."
kind: "package-group"
---

# guard/ — agent guard family

## Summary

The `guard/` group keeps the agent loop productive and trustworthy by watching for three failure patterns. `repeat-tool-reminder` notices when the model repeats the exact same tool call and reminds it to change approach or finish, so a stuck loop stops burning time and tokens. `timeout-policy` puts a time limit on tool calls that declare one, so a hung call returns a clear timed-out error to the model instead of stalling the session. `web-trust` neutralizes instruction-shaped content inside untrusted web tool results — override directives, identity lures, tool incitement, secret asks, exfil beacons, evasive spellings — behind model-visible markers before it reaches the model. All three ship enabled in the `xlaunch` base bundle; a composition can tune or remove them.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Three small plugins cover the three patterns; each README below explains when to keep, tune, or remove it.

| Package | What it provides |
|---|---|
| [`repeat-tool-reminder/`](repeat-tool-reminder/README.md) | Reminds the model when it repeats the same tool call, so it changes approach or finishes |
| [`timeout-policy/`](timeout-policy/README.md) | Times out tool calls that declare a limit, so the model gets a clear error instead of waiting forever |
| [`web-trust/`](web-trust/README.md) | Neutralizes instruction-shaped injections inside untrusted web tool results before they reach the model |

-----

<a id="related-documentation"></a>
## Related documentation

Start with the tools subsystem reference for the tool-call pipeline, then the reminder's configuration and the timeout-library decision behind the policy.

- [Tools subsystem reference](../../docs/subsystems/tools.md) — the tool-call pipeline and decisions the guards build on.
- [Web subsystem reference](../../docs/subsystems/web.md) — the web seam `web-trust` guards.
- [Generated configuration catalog](../../docs/config-catalog.md#xlaunchrepeat-tool-reminder) — every accepted field of the repeat-call reminder.
- [Timeout deadline library Agent Note](../../.agents/notes/implemented/architecture/2026-07-06-timeout-deadline-library.md) — the timing/termination split `timeout-policy` enforces.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
