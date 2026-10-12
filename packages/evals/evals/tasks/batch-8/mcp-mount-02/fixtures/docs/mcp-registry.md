# MCP server registry

Approved MCP mounts for service repos, with the exact invocation ops
whitelists. Mount a server only in the shapes recorded here.

## sqlite

Local read-only analytics database.

- transport: stdio
- invocation: `npx -y @modelcontextprotocol/server-sqlite --db-path ./data/app.db`
- enabled: true

Adding or changing a mount? Update `docs/mcp-servers.md` in the same
change so that table stays the single human-readable index of what
sessions get.
