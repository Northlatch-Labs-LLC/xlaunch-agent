// Assemble the harness the desktop shell ships: a plain npm install of the
// packed release tarballs into `apps/desktop/payload`, which electron-builder
// copies verbatim into the app's resources. A packed install is what a
// customer gets from the registry, so it is the only honest payload; the
// repository's pnpm tree is symlinks and workspace links and cannot ship.
//
// Run from apps/desktop after `pnpm run build:official` and one
// `release:pack` per family (dist/npm-xlaunch and dist/npm-vendor at the root).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const desktop = resolve(here, '..')
const root = resolve(desktop, '..', '..')
const families = ['npm-xlaunch', 'npm-vendor'].map(name => join(root, 'dist', name))

/** The package name a packed tarball carries, read from its own manifest. */
function nameOf(tarball) {
  const manifest = execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' })
  return JSON.parse(manifest).name
}

const dependencies = {}
for (const directory of families) {
  if (!existsSync(directory)) throw new Error(`${directory} is missing; run release:pack for every family first`)
  for (const file of readdirSync(directory).filter(name => name.endsWith('.tgz')).sort()) {
    const tarball = join(directory, file)
    dependencies[nameOf(tarball)] = pathToFileURL(tarball).href
  }
}
if (!('@xlaunch/cli' in dependencies)) throw new Error('@xlaunch/cli is not among the packed tarballs')

const payload = join(desktop, 'payload')
rmSync(payload, { recursive: true, force: true })
mkdirSync(payload)
writeFileSync(join(payload, 'package.json'), `${JSON.stringify({
  name: 'xlaunch-desktop-payload',
  version: '0.0.0',
  private: true,
  dependencies,
}, null, 2)}\n`)

// The same install release:verify-packed-install proves, for this machine's
// platform. Optional platform packages stay in: sharp's and koffi's prebuilt
// binaries ship that way.
const env = { ...process.env }
delete env.NODE_OPTIONS
console.log(`payload: installing ${String(Object.keys(dependencies).length)} tarballs into ${payload}`)
execFileSync('npm', ['install', '--no-audit', '--no-fund', '--package-lock=false'], { cwd: payload, env, stdio: 'inherit' })
console.log('payload: ready')
