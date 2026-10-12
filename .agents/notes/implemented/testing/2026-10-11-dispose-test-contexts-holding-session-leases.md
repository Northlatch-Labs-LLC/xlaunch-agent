# Agent Note: Test contexts holding session leases dispose before teardown

Status: implemented

## Problem

A suite that boots `JsonlSessionPersistence` and abandons the `Context` — no `afterEach` disposal — leaves every live session's write handle open, and each write handle holds a `SessionWriteLease` whose POSIX half is a `FileHandle` on `session.lock`. Node 26 turned GC finalization of an open `FileHandle` from a deprecation warning into a hard `ERR_INVALID_STATE` uncaught exception. Vitest reports those exceptions after the tests, so a suite whose assertions all pass still exits 1 — reproducibly in isolation, not under load. `tool-subagent-control.spec.ts` failed exactly this way: 29 passing tests, 6 `session.lock` finalization errors from parent and child sessions the tests never closed.

## Decision

Suites in this inventory boot their persistence-backed `Context` through a tracked `setup` helper and dispose in `afterEach` before deleting the temp roots, using the `ctx.fiber.dispose()` pattern the subagent suites already follow: the agent loop's ownership disposal settles live agents, which closes their session handles and releases the leases deterministically. `packages/subagent/tool-subagent-control/tests/tool-subagent-control.spec.ts` works this way. Disposal happens before `rmSync` so the handle close never races the directory removal, and contexts dispose in reverse creation order.

## Alternatives considered

- **Classifying the suite as load-sensitive in `processBoundTests`.** Rejected: the failure reproduces on a single isolated run, so it is not contention, and moving the suite between pools would not close a single handle.
- **Suppressing the GC finalization error in the test setup.** Rejected: it would hide real lease leaks everywhere, including in production paths, and the repo's sandbox rules forbid bypassing a test failure instead of fixing its cause.

## Consequences

The suite exits 0 repeatably on Node 26. The standing cost is a rule every persistence-backed suite must follow: a `Context` that opened sessions is disposed in teardown, because Node 26+ converts any abandoned `FileHandle` into a failing process. Suites created before this rule keep passing only as long as they dispose or never hold a lease at process exit.

## Testing

`npx vitest run packages/subagent/tool-subagent-control` exits 0 with zero uncaught exceptions across repeated runs, in isolation and inside its `thread-safe` inventory project; before the change the same run exited 1 with six `ERR_INVALID_STATE` finalization errors.
