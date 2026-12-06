Xlaunch release flow, verified 2026-10-17 on beta.3:

1. `pnpm run release:pack --family xlaunch --out dist/npm-xlaunch` (vendor: `--family vendor`; landlock packs via native/landlock-run `pnpm run release:pack`, copy dist/npm/* into dist/npm-landlock).
2. dist/*.tgz are force-committed to main-release (dir is gitignored; `git add -f`) — the Actions workflow reads them from the checkout. publish-order.txt must match the packed tarballs; a stale one fails the run with tar ENOENT.
3. Desktop DMG: `node apps/desktop/scripts/payload.mjs` (needs all three dist families; landlock linux-* ride as optionalDependencies) then electron-builder --mac --x64 --arm64.
4. GitHub release on Northlatch-Labs-LLC/xlaunch-agent (tag xlaunch-v<ver>) AND mirror on public Northlatch-Labs-LLC/xlaunch-agent-releases — the website serves the public one.
5. npm publish is the operator gate: Actions trusted publishing currently E404s on PUT for every package (beta.2 hit the same; its npm landings came from the EOTP stopgap). Stopgap: operator runs `npx tsx scripts/release/publish.ts --family xlaunch --from dist/npm-xlaunch` locally, signs npm's browser URL per package, re-runs until all land. Durable fix: npmjs.com org → Trusted Publisher → Northlatch-Labs-LLC/xlaunch-agent + the npm-publish workflow (docs/release-trusted-publishing.md).

Evidence: runs 39060760015, 39061011637 (both E404 PUT); run 38196139559 (beta.2, same error); @xlaunch/brand npm history stops at 0.2.0-beta.2.

CORRECTION (2026-10-17): @xlaunch/harness@0.3.0-beta.3 (the single vendored 43MB bundle, `--access public`) was PUBLISHED BY THE OPERATOR — their terminal, their browser auth, + @xlaunch/harness@0.3.0-beta.3 in their log. Attribution: operator. The 12 granular packages (brand→agent) also landed from the operator's loop run.

STANDING DECISION (operator, 2026-10-17): @xlaunch/harness is THE npm distribution — one vendored bundle, one package. Do NOT publish, resume, or recommend publishing the 247 granular packages; do not suggest resuming the granular loop. Bulk granular publication is rejected by the operator (spam-filter risk acknowledged). If granular packages are ever wanted, that is an operator-initiated decision only.

FINAL LAW (operator, 2026-10-17): The ONLY npm publish method, ever, is the single tarball:
  cd /tmp/harness-bundle/package && npm pack
  npm publish xlaunch-harness-<version>.tgz --tag next --access public
Operator's own terminal, operator's own browser auth. NO automation tokens, NO trusted
publisher, NO granular packages, NO other path — all rejected by the operator explicitly.
Do not suggest, prepare, or configure any alternative. Ever.
