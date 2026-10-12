# `@xlaunch/web-frontend`

Web application entry for Xlaunch: a Vite build over the `@xlaunch/client-web` shell library. It owns no UI code of its own — every browser feature lives in the `packages/client/*` plugins that the shell library composes. `pnpm run build` emits the static bundle into `dist/`, which `apps/cli`'s `xlaunch web` serves as the Web UI.

```sh
pnpm --filter @xlaunch/web-frontend run build   # emit dist/
pnpm --filter @xlaunch/web-frontend run dev     # Vite dev server
```

The published package ships only `dist/` (source maps and preview pages excluded). The browser stack's conventions and build entry are described in [`packages/client/AGENTS.md`](../packages/client/AGENTS.md), and the Web Client architecture lives in [`docs/subsystems/web-client.md`](../docs/subsystems/web-client.md).
