# Agent Note: Lease tests' Koffi mock forwards every argument form

Status: implemented

## Problem

The first native Windows run of the lease suite failed all 8 cross-process lock tests with `Unknown or invalid type name '__stdcall'` from Koffi. `refusingKoffi` forwarded only the single-prototype argument form that `posix.ts` uses, so on Windows — where `win32.ts` declares the semaphore API with the `(convention, name, result, arguments)` form — the wrapper passed the bare string `'__stdcall'` to `func()`, which Koffi parsed as a type name and rejected. Every lock-exclusivity and release assertion failed before any lock logic executed.

## Decision

`tests/libc-refusal.ts` forwards all `func()` arguments to the real Koffi and applies the flock-refusal interception only when the call is the single-string prototype naming `flock(`. The Win32 semaphore declarations reach the real kernel32 untouched; the POSIX refusal injection is unchanged. `KoffiLike` widened to match.

## Verification

The Windows measurement lane (`windows-measure.yml`) exercises the lease suite natively; the 8 previously failing tests pass there, and the POSIX lease suite stays green locally (19/19). The register: mission `2026-12-09-xlaunch-beta6-free-frontier`, `evidence/windows-failures-run48466524496.txt`.
