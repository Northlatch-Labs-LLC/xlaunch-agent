# Xlaunch

Xlaunch (`xlaunch`) is an AI agent that runs on your own computer. Give it a job and it does the work: it reads and writes files, runs the shell, browses the web, hands parts of the job to other agents, and keeps working on a schedule while you are away. It asks before it acts when you want it to, and every session is recorded.

It ships a Web UI, a TypeScript SDK, and an ACP server, all assembled from the same `@xlaunch/*` plugin packages. It is built on an **everything-is-a-plugin** architecture and powered by the third-party [Cordis](https://github.com/cordiverse/cordis) framework, whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

Xlaunch is a commercial product of Northlatch Labs LLC. It is proprietary software: internal production deployment, redistribution, and commercial use require a written licence — see [LICENSE](LICENSE).

## Install

Xlaunch needs Node.js 22.19 or newer.

```sh
npm install -g @xlaunch/cli
xlaunch web
```

`xlaunch web` starts the Web UI at `http://127.0.0.1:3080` and opens it in your browser. On first run it asks for your Xlaunch Gateway address and key.

## Experimental

Xlaunch is experimental software and moves fast: behaviour and configuration can change between releases. Read the [safety notice](SAFETY.md) before you run it; the agent can run commands on your computer. To report a security issue, see [SECURITY.md](SECURITY.md); the [threat model](docs/security/threat-model.md) and [hardening guide](docs/security/hardening.md) describe the controls.

## Run from a checkout

```sh
git clone https://github.com/Northlatch-Labs-LLC/xlaunch-agent.git xlaunch
cd xlaunch
pnpm install
pnpm run build
pnpm xlaunch web
```

`pnpm run build` prepares the repository artifacts. `pnpm xlaunch web` uses those built artifacts without rebuilding, starts the Web UI at `http://127.0.0.1:3080` by default, and opens it in the default browser for a local launch. Pass `--no-open` to run the server without opening a browser. See the [Web UI guide](docs/user/guide/index.md).

## Model access through the Xlaunch Gateway

Xlaunch talks to models through the Xlaunch Gateway. The default model route is named `xlaunch` and points at `https://gateway.xlaunch.work/v1`, authenticating with `XLAUNCH_API_KEY`, so a fresh install needs a key and nothing else. Set `XLAUNCH_GATEWAY_URL` to point the route at a gateway you run yourself. The route is served by the `llm-gateway` adapter; see the [providers guide](docs/user/guide/providers.md) for other routes and the `auto` model selection.

## Profiles

Every product is a `xlaunch --profile <name>` composition of the same plugin packages:

| Profile | Purpose |
| --- | --- |
| `web` | The Web UI and its host server (`pnpm xlaunch web`). |
| `sdk` | The JSON-RPC runtime the TypeScript SDK client drives. |
| `sdk-minimal` | A standalone, reduced SDK composition without the shared base bundle. |
| `acp` | The automation-only Agent Client Protocol server. |

## Settings and credentials

- `~/.xlaunch/settings.yaml` — user settings, including model routes and per-plugin configuration.
- `~/.xlaunch/.credentials.yaml` — credentials such as `XLAUNCH_API_KEY`; never commit this file.

Environment variables use the `XLAUNCH_` prefix and override file values.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

For agents, follow [AGENTS.md](AGENTS.md).

## License

Proprietary — © 2026 Northlatch Labs LLC. All rights reserved; see [LICENSE](LICENSE). The source-vendored libraries under `vendor/` remain under their own upstream licences.

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
