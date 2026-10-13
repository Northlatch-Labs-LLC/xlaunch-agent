/**
 * Drop a root `.tsbuildinfo` whose recorded program lists files that no longer
 * exist, so the next `tsc -b` rebuilds fresh instead of failing TS6053.
 *
 * Why this exists: `tsc -b` records its program's file list in the buildinfo,
 * and the oxlint contract probe (`scripts/oxlint-contract.spec.ts`) writes
 * transient `oxlint-contract-*.ts` files into tsconfig-included test
 * directories for a few seconds — that is the point of the probe: oxlint must
 * resolve those directories' owning project. When a concurrent gate builds
 * while a probe is on disk, the buildinfo captures it, the probe's cleanup
 * deletes it, and every later incremental build fails with
 * "error TS6053: File ... not found". A captured-then-deleted entry cannot be
 * trusted, so the whole buildinfo is discarded; `tsc -b` then rebuilds the
 * program from the include globs, which no longer match anything transient.
 *
 * Deleting a buildinfo is always safe: it carries no source of truth, only
 * the previous program's cache.
 *
 * Wired before the `tsc -b` invocations of the lint and typecheck pipelines
 * (package.json `build:lib:host` and `typecheck:contracts-ready`), which are
 * the consumers that fail loud on phantoms.
 * @module scripts/scrub-stale-buildinfo
 */
import { existsSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'

const BUILDINFOS = ['tsconfig.host.tsbuildinfo', 'tsconfig.client.tsbuildinfo']

/** The repository root: this script's directory's parent. */
const root = join(import.meta.dirname, '..')

let scrubbed = 0
for (const name of BUILDINFOS) {
  const path = join(root, name)
  if (!existsSync(path)) continue
  let recorded: unknown
  try {
    recorded = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    // An unreadable buildinfo is stale by definition.
    await rm(path)
    scrubbed += 1
    console.log(`scrub-stale-buildinfo: ${name} is unreadable — removed`)
    continue
  }
  if (typeof recorded !== 'object' || recorded === null) {
    await rm(path)
    scrubbed += 1
    console.log(`scrub-stale-buildinfo: ${name} is not an object — removed`)
    continue
  }
  const fileNames: unknown = Reflect.get(recorded, 'fileNames')
  if (!Array.isArray(fileNames)) continue
  const missing = fileNames.filter(entry => typeof entry === 'string' && !existsSync(join(root, entry)))
  if (missing.length === 0) continue
  await rm(path)
  scrubbed += 1
  console.log(`scrub-stale-buildinfo: ${name} listed ${String(missing.length)} missing file(s) (e.g. ${String(missing[0])}) — removed`)
}
if (scrubbed === 0) console.log('scrub-stale-buildinfo: buildinfos clean')
