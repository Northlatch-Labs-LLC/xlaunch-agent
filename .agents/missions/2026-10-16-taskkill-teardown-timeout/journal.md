# Journal: 2026-10-16-taskkill-teardown-timeout

Append-only record. Evidence quotes real command output; claims cite it.

## 2026-10-16

**Context.** Performance review (code-review-performance, earlier this session) found F2: both
production `taskkill` sites called `spawnSync` with no timeout — the only unbounded sync
spawns in production. `/bug-fix` invoked with no bug named; F2 was the only live actionable
defect, so it was taken as the target (stated to the operator in the same turn; no competing
bug report existed).

**Fix.** `TASKKILL_TIMEOUT_MS = 5_000` exported from `windows-inspector.ts` (precedent:
`SYSTEMCTL_TIMEOUT_MS = 5_000` in `linux-scope.ts`); both sites pass `timeout`. Import
direction safe: `spawn.ts` already loads `windows-inspector.ts` transitively via
`process-inspector.ts`.

**Regression-proof discipline.** Two traps hit and closed:
1. First proof attempt ran no tests (`pnpm` not on the sandboxed shell PATH; toolchain
   lives at `/usr/local/bin`). Re-ran with `export PATH="/usr/local/bin:$PATH"`.
2. First strengthened-test run **passed against the unfixed code**: vitest's SSR transform
   resolves a missing named export to `undefined`, so `expect(undefined).toBe(undefined)`
   was vacuous. Fixed by asserting `TASKKILL_TIMEOUT_MS).toBeGreaterThan(0)` first.
   Final proof (stash-revert src, run both suites): `2 failed | 99 passed` — exactly the
   2 new tests fail without the fix. With fix: `101 passed | 2 skipped`.

**Gates (real output).**
- Scoped suites: `Test Files 2 passed (2) · Tests 101 passed | 2 skipped (103)`.
- Typecheck: `npm run typecheck` → exit 0 (`build:lib:host` + `typecheck:contracts-ready`).
- Lint: `Found 0 warnings and 3 errors` — **identical on clean HEAD** (all 3 in
  `packages/durable/durable/src/checkpoint.ts`, untouched by this change). Baseline proven
  by `git stash -u` A/B.
- Full suite: 40 failed / 16197 passed. **All 40 A/B-attributed to environment on clean
  HEAD**: `fs-sandbox` 20 (`EPERM mkdtemp ~/.xlaunch-fssbx-*`), `run-gates` 6
  (`EPERM spawn`), `process-exit` 5 (`spawnSync /bin/ps EPERM`), `terminal-bash/local` 6,
  loader-compositions 2, `gen-tsconfig-paths` 1. Zero attributable to the change.
- Pre-commit hooks: `✓ lint (staged) · ✓ whitespace · ✓ vendor manifest guard`.

**Commit.** `3efadb8` `fix: bound taskkill teardown invocations with a 5s timeout`
(5 files, +51/−6), local only — push is operator-gated (irreversible action).

**Delivery.** `delivery/DELIVERY.md` in this folder. Home missions root
(`~/.agents/missions/`) was the first choice to keep the repo clean, but the session
sandbox denies home writes; the workspace `.agents/missions/` root is the sanctioned
pattern (prior mission `2026-09-26-security-audit-and-remediation` is git-tracked there,
and `.gitignore` does not exclude it). Mission files left uncommitted for the operator's
call on including them.
