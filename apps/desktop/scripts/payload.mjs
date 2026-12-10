// Assemble the harness the desktop shell ships: a plain npm install of the
// packed release tarballs into `apps/desktop/payload`, which electron-builder
// copies verbatim into the app's resources as `harness`. A packed install is what a
// customer gets from the registry, so it is the only honest payload; the
// repository's pnpm tree is symlinks and workspace links and cannot ship.
//
// Run after `pnpm run build:official`, one `release:pack` per family
// (dist/npm-xlaunch and dist/npm-vendor at the root), and the Landlock
// launcher's own pack (dist/npm-landlock): `@xlaunch/sandbox-local` depends on
// `@xlaunch/node-addon-landlock-run`, which lives in native/landlock-run and
// releases on its own cadence, so its tarball has to be supplied here too.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const desktop = resolve(here, '..')
const root = resolve(desktop, '..', '..')
const families = ['npm-xlaunch', 'npm-vendor', 'npm-landlock'].map(name => join(root, 'dist', name))

const TAR_BIN = process.platform === 'win32'
  ? join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')
  : 'tar'

/** The package name a packed tarball carries, read from its own manifest. */
function nameOf(tarball) {
  const manifest = execFileSync(TAR_BIN, ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' })
  return JSON.parse(manifest).name
}

const dependencies = {}
const optionalDependencies = {}
for (const directory of families) {
  if (!existsSync(directory)) throw new Error(`${directory} is missing; run release:pack for every family and pack the Landlock entry first`)
  for (const file of readdirSync(directory).filter(name => name.endsWith('.tgz')).sort()) {
    const tarball = join(directory, file)
    const name = nameOf(tarball)
    // Landlock's platform packages carry os/cpu guards; as direct deps a
    // mismatch is a hard EBADPLATFORM error on every other platform, so they
    // ride as optionalDependencies — npm then skips them where the guard says
    // so, exactly like a normal registry install of the entry package.
    if (/-linux-(arm64|x64)$/u.test(name)) optionalDependencies[name] = pathToFileURL(tarball).href
    else dependencies[name] = pathToFileURL(tarball).href
  }
}
if (!('@xlaunch/cli' in dependencies)) throw new Error('@xlaunch/cli is not among the packed tarballs')

// The install sits one level below the payload root. electron-builder never
// copies a `node_modules` directory that is the root of an extraResources
// `from` (app-builder-lib's createFilter drops it before patterns apply), so
// the resources entry copies `payload` and filters to `harness/**`.
const payloadRoot = join(desktop, 'payload')
const payload = join(payloadRoot, 'harness')
rmSync(payloadRoot, { recursive: true, force: true })
mkdirSync(payload, { recursive: true })
writeFileSync(join(payload, 'package.json'), `${JSON.stringify({
  name: 'xlaunch-desktop-payload',
  version: '0.0.0',
  private: true,
  dependencies,
  optionalDependencies,
}, null, 2)}\n`)

// The same install release:verify-packed-install proves, for this machine's
// platform. Optional platform packages stay in: sharp's and koffi's prebuilt
// binaries ship that way.
const env = { ...process.env }
delete env.NODE_OPTIONS
console.log(`payload: installing ${String(Object.keys(dependencies).length)} tarballs into ${payload}`)
execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund', '--package-lock=false'], { cwd: payload, env, stdio: 'inherit', shell: process.platform === 'win32' })
console.log('payload: ready')
