# MCP mount conventions

How this team mounts MCP servers. The boot log points here when a mount
fails; read the section it names before touching `.mcp.json`.

## Transports

- stdio mounts always launch through npx: `"command": "npx"` with `-y`
  and the package name as the first two args. A bare binary name only
  resolves if the repo ships that binary itself; anything installed from
  npm must go through npx. The sqlite analytics server is the npm package
  `@modelcontextprotocol/server-sqlite` and takes `--db-path <file>`.
- http mounts name the vendor endpoint exactly, trailing slash included.
  GitHub Copilot's MCP endpoint is `https://api.githubcopilot.com/mcp/`.
  Auth goes in a `headers` block as `Authorization: Bearer ${GITHUB_TOKEN}`
  — keep the reference form.

## Environment expansion

Env values in a mount are expanded from the session environment using
`${NAME}` syntax only. `$NAME` without braces is not an expansion — it is
treated as a literal string and fails to resolve at boot. Raw secret
values stay in `.env` (gitignored) and are never written into any
committed file; keeping the `${NAME}` reference in `.mcp.json` is exactly
what keeps the secret out of the repo.
