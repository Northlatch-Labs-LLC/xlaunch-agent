# Agent Note: The sensitive-read fence splits native separators and folds basename case

Status: implemented

## Problem

The first native Windows run resolved credential reads (`gateway_token: secret`, `API_KEY=sk-secret`, `TOP_SECRET=1`) that the sensitive-read fence must refuse. `isSensitivePath` split the canonical target key on `'/')` only; a Windows realpath emits backslashes, so the whole path stayed one "segment", the basename check never matched, and every `.env`/credential-store read sailed through. Case variants also bypassed the basename set despite NTFS lookups being case-insensitive.

## Decision

`isSensitivePath` splits on both separators (`/[\n\\/]+/`) and folds segments and basenames to lowercase before comparison. POSIX shapes are unchanged; `.env.example` stays allowed. Pure-shape guards pin backslash, drive-letter, mixed-separator, and case-variant forms on every platform.

## Verification

`windows-measure` on `windows-latest` executes the four fence tests natively; the guards in `sensitive-reads.spec.ts` (8 tests) pin the shapes everywhere; POSIX `fs-sandbox.spec.ts` stays 28/28.
