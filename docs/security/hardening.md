# Hardening Guide

How to configure Xlaunch for a least-privilege posture: what to set, where it lives, and what each choice costs. The [threat model](threat-model.md) says which control answers which threat; this page orders the settings an operator touches.

## Start from the defaults

The shipped composition already does the conservative thing: the web server binds `127.0.0.1`, the default permission preset pairs `workspace-write` with `ask`, settings live in an owner-only document, and credential values stay out of settings entirely. Do not relax any of these without a reason written down somewhere.

Keep the server on loopback. The carrier performs no TLS or authentication itself; the shipped composition's Host/Origin checks and session authentication protect the routes it serves. Binding `0.0.0.0` without supplying those controls in your own composition exposes the API to the network.

## Choose the permission preset deliberately

The Permissions selector writes two knobs — sandbox mode and approval policy — as one named bundle. The default table ships two presets: `workspace-write` (`workspace-write` + `ask`) and `danger-full-access` (`danger-full-access` + `never`). See [Permission Presets](../subsystems/permission-presets.md).

- Interactive work on a project you own: the `workspace-write` preset, the default.
- Unattended runs, CI, or any session nobody watches: `never` approval policy, so every ask resolves `rejected` deterministically; pair it with `read-only` sandbox mode if the session must not write.
- `danger-full-access` disables confinement entirely; use it only for sessions whose blast radius you have already accepted.

## Sandboxing and what `partial` means

A sandbox mode governs file effects only — network and process visibility sit outside the vocabulary — and the backend reports whether enforcement is `full` or `partial` on the host. Older Landlock ABIs and the Windows ACL runner are current `partial` cases. Consumers that need an absolute boundary must reject `partial`; verify the reported enforcement on your platform before relying on it. See [Sandbox](../subsystems/sandbox.md).

## Keep secrets out of settings

Settings and `cordis.yml` carry credential *references* — environment-variable names — and the credential provider owns the values, resolving once per operation so a rotated secret reaches the next request without a restart. Store provider keys in the credential store or export them in the launching environment rather than pasting them into settings — a project `.env` cannot carry `XLAUNCH_*` names, the CLI refuses it at boot because that file travels with a clone; the settings schema separately declares `RedactedSecret` positions so values that are set are masked in reads. See [User Credentials](../subsystems/credentials.md).

MCP server entries follow the same rule: the per-server `env` map is the only narrowing a stdio server gets beyond the scrubbed ambient environment, so name the variables it needs and nothing more.

## Treat the settings document as an admin surface

Whoever writes the settings document controls model routes, MCP servers, and the sandbox and approval defaults — it is an owner-only file under the harness home precisely because it is an admin surface. Sync it, back it up, and restrict it like you would any other admin configuration, not like a cache. See [Threat model](threat-model.md#trust-boundaries).

## Review what the session can reach

Before an unattended run, check the workspace root the session was given — `workspace-write` makes everything under it writable — and remove anything you would not hand to a contractor: credential files, `.env` copies, deploy keys. Every plugin row in the active composition runs in-process with full host authority; only load plugins whose publisher you trust.
