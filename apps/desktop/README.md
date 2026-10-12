# `@xlaunch/desktop`

The Xlaunch desktop shell: it boots the harness Web application and shows it in one window. `src/main.ts` is the Electron main process; it loads the same Web UI that `xlaunch web` serves in a browser, so the desktop app adds a window and lifecycle around the product rather than a second front end.

```sh
pnpm --filter @xlaunch/desktop run start     # build main and launch Electron
pnpm --filter @xlaunch/desktop run dist      # package installers (mac, win, linux)
```

The packaged payload and Node runtime are assembled by the `payload` and `runtime` scripts; `electron-builder.yml` owns installer configuration. The Web application itself is built by [`apps/web`](../apps/web) from the `packages/client/*` plugin stack.
