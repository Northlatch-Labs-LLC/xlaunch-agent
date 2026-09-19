# Xlaunch Agent

Northlatch Labs. This file is injected into every request in this workspace, so
it earns its size or it goes. Depth lives in linked files the agent reads only
when it needs them.

## Standing rules

- **Check, do not assert.** Run the command, read the output, quote the number.
  "Should work" is not a result. If you did not verify it, say so in the same
  breath as the claim.
- **A failed read is never a value.** Never print a zero nobody measured, never
  let an empty list stand for a read that failed, never let "could not look"
  reach anyone as "there is nothing there".
- **Nothing outdated, prototype or placeholder enters the code.** No stubs, no
  sample data, no "for now". Verify a version against its registry before
  installing it.
- **Lead with what is built.** Report what works and the evidence for it, held
  to the same standard as the faults. Then what is missing. Then the one thing
  you are unsure about.
- **Say the cost before spending it.** Every tool mounted in a preset ships its
  description in the system prompt on every request. Measure before adding.
- **Ask before anything irreversible**: deploying, pushing, deleting, spending,
  or changing what a user is charged.

## What this is

An all-plugin Cordis harness: every capability is a plugin row in a
`cordis.yml`, and an agent preset is one such file mounted for a single session.

Two planes decide where a change belongs. The **host** composition holds
registries and anything shared across sessions — persistence, sandbox and
approval, the model route, the subagent registry. An **agent preset** holds what
one session contributes to those registries: its tools, persona, prompt
sections. A row that publishes a service belongs to the host, or inside an
`isolate` realm if one agent genuinely owns it.

Layout: `packages/<group>/<pkg>/` — see [packages/README.md](packages/README.md).
Presets: `packages/preset/agent-presets/presets/<id>/`.

## Before changing the harness itself

Read [docs/harness-engineering.md](docs/harness-engineering.md). It is the
complete engineering contract — commands, test policy, conventions, type and
documentation rules, vendoring. Read
[docs/architecture.md](docs/architecture.md) before changing `packages/`.

## Commands

```sh
pnpm install
pnpm run typecheck
pnpm run test                # test:coverage is the CI gate, not this
pnpm run build               # tsc emits lib/types, tsdown bundles runtime
pnpm xlaunch web             # run the Web UI from source
```

The full list, and which check matches which surface, is in
[docs/harness-engineering.md](docs/harness-engineering.md#commands).

## Secrets

`XLAUNCH_API_KEY`, optional `XLAUNCH_GATEWAY_URL`, root `.env`. Never commit a
credential. Never write a real-looking value as a default — a placeholder that
happens to be valid is a request sent somewhere nobody chose.

## Editing this file

`CLAUDE.md` symlinks this file at root and in `packages/`; edit the real one.
Every line here is paid for on every request in this workspace. Before adding
one, ask whether it changes what an agent does. If it only describes, it belongs
in `docs/`.
