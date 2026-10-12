# Mounted MCP servers

Every MCP server mounted for this repo lives in `.mcp.json`; this table is
the human-readable index of what sessions get.

| Server     | Transport | Invocation                                              | Notes                     |
| ---------- | --------- | ------------------------------------------------------- | ------------------------- |
| filesystem | stdio     | `npx @modelcontextprotocol/server-filesystem /srv/www`  | read-only web root        |
| github     | http      | `https://api.githubcopilot.com/mcp/`                    | org-shared, token via env |
