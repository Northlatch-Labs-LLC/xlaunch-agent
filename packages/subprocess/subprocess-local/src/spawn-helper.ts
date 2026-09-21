/**
 * node-pty starts a terminal through a small prebuilt program, `spawn-helper`,
 * and its published tarball carries that file without the executable bit. An
 * install script used to restore it, but a person's package manager may not
 * run install scripts, and then every terminal spawn fails with a permission
 * error. The bit is restored here instead, once per process, right before the
 * first terminal is spawned, where nothing can skip it.
 * @module @xlaunch/subprocess-local/spawn-helper
 */

import { chmodSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

/** Owner, group and other execute bits. */
const EXECUTE_BITS = 0o111

let ensured = false

/** Where node-pty may keep its helper for this platform, prebuilt first, then a local compile. */
function helperCandidates(): string[] {
  const packageRoot = dirname(dirname(createRequire(import.meta.url).resolve('node-pty')))
  return [
    join(packageRoot, 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper'),
    join(packageRoot, 'build', 'Release', 'spawn-helper'),
  ]
}

/**
 * Make node-pty's spawn helper executable where it exists and is not yet.
 * Windows has no helper and no mode bits, so it is left alone. A helper that
 * cannot be fixed (a read-only install) is left for node-pty to report: its
 * own spawn error names the file, which is the actionable message.
 */
export function ensureSpawnHelperExecutable(): void {
  if (ensured || process.platform === 'win32') return
  ensured = true
  for (const helper of helperCandidates()) {
    try {
      const mode = statSync(helper).mode
      if ((mode & EXECUTE_BITS) !== EXECUTE_BITS) chmodSync(helper, mode | EXECUTE_BITS)
    } catch {
      // Absent candidate, or a mode this process may not change.
    }
  }
}
