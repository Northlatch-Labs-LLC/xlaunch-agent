#!/usr/bin/env node
/**
 * `xlaunch-evals` process entry: dispatch to the CLI commands and translate
 * the exit code into the process status. Run from source via tsx
 * (`pnpm run evals:canary` and siblings).
 * @module @xlaunch/evals/bin
 */

import { main } from './cli.ts'

/* v8 ignore file -- thin process dispatch; command behavior is covered directly */
process.exitCode = await main(process.argv.slice(2), {
  stdout: (text) => { process.stdout.write(text) },
  stderr: (text) => { process.stderr.write(text) },
})
