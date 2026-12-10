# Agent Note: Windows singles — picker scope compare, platform-true assertions

Status: implemented

## Problem

Four one-off native Windows failures: the directory picker rejected every in-scope descendant (`posix.sep` prefix fence on backslash paths); the atomic-write trace asserted a POSIX-only directory-entry flush; the evals owner-copy test asserted POSIX mode bits Windows does not carry; the `import.meta.resolve` guard asserted a `/`-separated URL tail.

## Decision

The picker's scope fence compares in the host's own shape — on win32 both sides fold case and extend across `win32.sep` (8.3 aliases may still need realpath equality; the first-order separator bug is fixed and guarded). The atomic-write expectation and the evals mode assertion are platform-aware. The resolve guard normalizes separators before matching.

## Verification

Each touched suite green locally; the `windows-measure` lane is the Windows oracle. Remaining known Windows failures after this batch: none expected in the register; the macOS pwsh-persistent PTY cluster is tracked separately.
