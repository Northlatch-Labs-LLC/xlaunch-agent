# Agent Note: root-marker spec builds fixture paths with node:path

Status: implemented

## Problem

All four `findProjectRoot` provider tests failed on native Windows: the fixture keyed its fake filesystem on POSIX literals (`/outer/inner/.git`) and asserted POSIX-shaped roots, while `findProjectRoot` walks with `dirname`/`join` and emits native separators and drive letters (`D:\outer\inner\work`). The walk never matched a fixture key, bottomed out at the drive root, and returned the working directory in native form — correct product behavior asserted against platform-naive expectations.

## Decision

The spec derives every fixture path and expectation through `resolve`/`dirname`/`join` (the same primitives the product walks with) and asserts those values, dropping hardcoded POSIX literals. A fixture-portability guard asserts the resolved shape stays absolute per host. Product code is untouched: the walk was already correct on both platforms.

## Verification

Root-marker spec 5/5 locally; the `windows-measure` lane runs it natively on `windows-latest` where it previously failed 4/4.
