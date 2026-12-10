# Agent Note: Executors classify the deadline-owned start-race rejection

Status: implemented

## Problem

The first native Windows run failed the pwsh executor's timeout and abort tests: `run()` rejected with the caller-owned `TimeoutReason` instead of returning a classified `ShellRunResult`. When a short deadline (100 ms) wins the race against the Windows runner's child start commit, the runner reports `subprocess target start was cancelled`, `mapStartFailure` substitutes the stored cancellation reason, and `done` rejects with it — past `pwsh-local`'s unguarded `await handle.done`, into the test as an error.

## Decision

The subprocess layer's contract stands: it reacts to aborts and callers own classification, including the rejection shape. The executors are the callers, so `bash-local` and `pwsh-local` `runArgv` catch a `done` rejection while their own deadline signal is aborted and settle the outcome as a signal termination (`exitCode: null, signal: 'SIGTERM'`), letting the existing `timedOut`/`aborted` classification run. Anything else still rejects. `bash-local` needed the same guard: its suite has never executed on Windows, and the identical race applies.

## Alternatives considered

Settling `done` as a signal termination inside the Windows job owner (mirroring the Linux scope-exit branch) was rejected: three existing windows-job tests pin reject-with-caller-reason as the contract, and the layer's own comment assigns classification to callers.

## Verification

Pure-seam regression guard in the pwsh executor spec: a start-race runtime rejects `done` with the deadline reason on abort; the run classifies `timedOut: true`, `aborted: false`, `exitCode: null` instead of throwing. POSIX suites green (42 passed). Windows proof: the `windows-measure` lane on `windows-latest`.
