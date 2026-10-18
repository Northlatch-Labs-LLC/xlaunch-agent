# Delivery: taskkill teardown invocations are time-bounded

**Mission:** 2026-10-16-taskkill-teardown-timeout · **Commit:** `3efadb8` on `main-release` · **Date:** 2026-10-16

## 1. Outcome (business terms)

On Windows, ending a process tree invoked `taskkill` with **no time limit**. A wedged
`taskkill.exe` — hung on a stuck driver, an unresponsive WMI query, or a pathological
process table — would block the harness event loop for as long as it hung, stalling every
concurrent operation: tool calls, terminal polling, UI responsiveness. Teardown is the worst
place for an unbounded hang, because it runs during cleanup and shutdown paths where a user
is already waiting for the agent to finish or exit.

Every `taskkill` invocation now carries a **5-second timeout**. A timed-out kill is
contained exactly like any other nonzero outcome the idempotent-teardown contract already
tolerates (absent tree, exit race, missing binary): silently, because teardown retries and
the next poll re-checks liveness.

## 2. What changed

| File | Change |
| --- | --- |
| `packages/subprocess/subprocess-local/src/windows-inspector.ts` | New exported `TASKKILL_TIMEOUT_MS = 5_000`; `taskkillTree` passes `timeout` |
| `packages/subprocess/subprocess-local/src/spawn.ts` | `taskkillProcessTree` imports the constant and passes `timeout` |
| `tests/spawn.spec.ts` | Updated pinned-options assertion; added regression test |
| `tests/windows-inspector.spec.ts` | Updated both tier assertions; added regression test |
| `README.md` | Known-Limitations bullet documents the bound |

5 files, +51/−6. Both production `taskkill` sites were the only unbounded synchronous
spawns in the production tree (performance review 2026-10-16, finding F2; 48 sync-call
matches total, 42 in tests/evals, 4 production sites already bounded or one-shot).

## 3. How to use it

Nothing to operate. The bound applies automatically to both Windows teardown tiers —
the terminal-session TERM→`/F` escalation and the ordinary-tree fallback kill — and to
the host-exit synchronous finalization path. No configuration surface was added: a
configurable timeout would violate the package rule against public choices without a
current consumer (packages/AGENTS.md, "Require evidence for public choices").

## 4. Runbook

- **See the bound:** `grep -n TASKKILL_TIMEOUT_MS packages/subprocess/subprocess-local/src/*.ts`
- **Re-run the regression tests:** `npx vitest run packages/subprocess/subprocess-local/tests/windows-inspector.spec.ts packages/subprocess/subprocess-local/tests/spawn.spec.ts` — 101 passed, 2 skipped expected on any host.
- **Verify the timeout fires (Windows only):** the timeout path itself was not exercised on this host (see Limitations); on Windows, a deliberately wedged helper would be killed by Node at 5 s and `spawnSync` returns `error: 'ETIMEDOUT'`, which the unchecked-outcome contract absorbs.

## 5. Rollback

`git revert 3efadb8` — single commit, no schema/data/config migration, no API change.
The exported constant is additive; reverting removes both the bound and the tests that pin it.

## 6. Impact metrics

- **Event-loop exposure:** worst-case block per `taskkill` call drops from **unbounded** to **≤ 5 s** (plus kill overhead).
- **Code cost:** 2 production lines changed (the `timeout` options), 1 new constant, 2 regression tests, 1 README sentence.
- **Latency cost in the normal case:** zero — the timeout only fires when the helper is already wedged past 5 s, a case that previously hung indefinitely.
- **Verification:** both directly-affected suites green (101/101); typecheck green; lint = pre-existing baseline (3 errors in `durable/checkpoint.ts`, proven identical on clean HEAD); full-suite run's 40 failures all A/B-attributed to this shell's sandbox on clean HEAD (`EPERM spawn`/`mkdtemp`/`/bin/ps`), none attributable to the change.

## 7. Limitations

- **Windows-only path, macOS host.** The bound is verified by mocked-`spawnSync` unit assertions (options-object pins), not by live `taskkill` execution or an observed 5-second kill. The assertions fail without the fix — proven by stash-revert: exactly the 2 new tests failed, 99 others passed.
- **First run of the strengthened tests passed against unfixed code.** The initial regression assertions (`expect(undefined).toBe(undefined)`) were vacuous under vitest's SSR transform, where a missing named export resolves to `undefined`. Fixed by asserting `TASKKILL_TIMEOUT_MS > 0` first; recorded here because it is a reusable trap.
- **The 5-second value is precedent-backed, not measured on Windows.** It mirrors `SYSTEMCTL_TIMEOUT_MS = 5_000` (`linux-scope.ts`), this package's existing bound for one external binary invoked during teardown.

## 8. Next moves

1. **Windows CI lane** should run `windows-inspector.spec.ts` and `spawn.spec.ts` (they are host-agnostic by design; this is a lane-existence question, not a code change).
2. **F1 from the review stays deferred:** the macOS `/bin/ps` `execFileSync` in `process-inspector.ts` (1–2 sync forks per terminal-readiness poll, ~10–30 ms each) is architectural; converting it means rewriting the deliberate sync `ProcessInspectorInternals` interface. Requires a measured production harm report first — no current consumer.
3. **Push `3efadb8`** — held for operator approval per the standing irreversible-action rule; pre-push hook runs the full typecheck.
