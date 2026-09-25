# Threat Model

A reference for what Xlaunch trusts, what it protects, and which control answers each threat. It names live mechanisms and links the owning page; [SAFETY.md](../../SAFETY.md) is the user-facing notice and stays the summary of last resort.

## Trust boundaries

Xlaunch runs model-generated tool calls on a host machine. Four boundaries carry the risk:

- **Model → host.** Every tool call originates from model output. Nothing the model produces is trusted input; the pipeline treats it as a request that must pass approval and sandbox checks before execution.
- **Settings document → harness.** The file-settings provider parses an owner-only document (`0600` file, `0700` harness home) and hot-publishes external edits. Whoever can write that document controls configuration: model routes, MCP servers, sandbox and approval defaults.
- **Browser → web server.** The host webserver serves loopback by default and accepts only `127.0.0.1` or `0.0.0.0` as its bind; it owns no TLS, authentication, or Origin policy itself. The shipped Web composition adds Host/Origin checks plus browser-session authentication for every Host API route.
- **Plugin → harness.** A plugin row executes in-process with the full authority of the host composition. Loading third-party plugins is an act of trust in the plugin's publisher, not a confined operation.

## Assets

- Files under the workspace root and the rest of the host filesystem the process can reach.
- Credentials: provider keys and MCP server environments, held by the [credential store](../subsystems/credentials.md) in an owner-only file under the harness home (`0600`, plaintext), never inside the settings document.
- The session log, which records conversations, tool calls, and results.
- Host process and network reach available to an unrestricted subprocess.

## Controls and the threats they answer

| Threat | Control | Owning page |
|---|---|---|
| Model-driven file damage outside the workspace | Sandbox `workspace-write` / `read-only` modes with reported `full`/`partial` enforcement | [Sandbox](../subsystems/sandbox.md) |
| Destructive or irreversible actions | Fail-closed approval: `allowed-once` is the only granting outcome; missing or broken answerers resolve `unavailable` | [User approval](../subsystems/approval.md) |
| Unattended runs acting without oversight | Per-session approval policy `never` returns deterministic rejection without dispatching answerers | [User approval](../subsystems/approval.md) |
| Secret leakage through settings reads and logs | `RedactedSecret` positions declared in the settings schema | [Settings](../subsystems/persistence.md) |
| Drive-by access to the local UI | Loopback default bind, Host/Origin checks, session authentication in the shipped composition | [Web server](../subsystems/web-server.md) |
| A stopped or edited MCP server lingering | Settings-keyed reconciliation: removal disposes the child fiber and unregisters its tools | [MCP](../subsystems/mcp.md) |

## Non-goals

- **No guarantee against the approved.** Sandbox and approval bound what a tool call may do; resources the configuration deliberately grants remain exposed, including every file under the chosen workspace root in `workspace-write`.
- **Partial enforcement is not full.** Older Landlock ABIs and the Windows ACL runner govern only a subset of promised effects; callers requiring an absolute boundary must reject `partial` rather than assume it.
- **No model-output sanitization layer.** Prompt-injected content that reaches a tool call is governed by the same approval and sandbox controls as any other call; there is no separate filter.
- **No multi-tenant isolation.** Sessions within one host composition share its registries and trust; Xlaunch does not defend one session against another.

## Known limits

The webserver carrier performs no authentication of its own: a composition that binds `0.0.0.0` without supplying route authentication exposes the API. The MCP manager inherits the ambient environment for stdio servers, so a server entry's `env` map is the only per-server narrowing. Settings and the session log are plaintext at rest under the harness home; disk encryption, not Xlaunch, protects a stolen device. See [SAFETY.md](../../SAFETY.md) for the standing advice: least privilege, disposable environments, and backups.
