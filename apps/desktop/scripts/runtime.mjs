// Fetch the Node runtime the desktop shell ships and launches the harness with.
//
// The harness is built and tested on Node, not on Electron's embedded Node,
// and its module loader reaches Node internals through a native addon built
// per Node release. Running it on another runtime is what broke the first
// packaged builds, so the app carries the official Node binary for its
// platform, pinned in runtime.json, and the shell spawns that.
//
// Usage: node scripts/runtime.mjs [--platform darwin|linux|win32] [--arch x64|arm64]
// The result lands in apps/desktop/runtime/current, which electron-builder
// copies to the app's resources as `node`. One build targets one platform, so
// the staging directory holds one runtime at a time.

import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const desktop = resolve(here, '..')
const { node: version } = JSON.parse(readFileSync(join(desktop, 'runtime.json'), 'utf8'))
if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/u.test(version)) {
  throw new Error(`runtime.json must pin "node" to an exact version; found ${JSON.stringify(version)}`)
}

const { values } = parseArgs({
  options: { platform: { type: 'string' }, arch: { type: 'string' } },
})
const platform = values.platform ?? process.platform
const arch = values.arch ?? process.arch

/** The archive nodejs.org publishes for one platform, and the binary inside it. */
function distribution() {
  const distPlatform = { darwin: 'darwin', linux: 'linux', win32: 'win' }[platform]
  if (distPlatform === undefined) throw new Error(`no Node distribution for platform ${platform}`)
  if (!['x64', 'arm64'].includes(arch)) throw new Error(`no Node distribution for arch ${arch}`)
  const stem = `node-v${version}-${distPlatform}-${arch}`
  const extension = platform === 'darwin' ? 'tar.gz' : platform === 'linux' ? 'tar.xz' : 'zip'
  const binary = platform === 'win32' ? `${stem}/node.exe` : `${stem}/bin/node`
  return { archive: `${stem}.${extension}`, binary, target: platform === 'win32' ? 'node.exe' : join('bin', 'node') }
}

/**
 * Download one file from nodejs.org.
 * @param {string} name - the file name under the version's dist directory.
 * @returns {Promise<Buffer>} the file's bytes.
 */
async function download(name) {
  const url = `https://nodejs.org/dist/v${version}/${name}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${String(response.status)} ${response.statusText}`)
  return Buffer.from(await response.arrayBuffer())
}

const { archive, binary, target } = distribution()
const cache = join(desktop, '.cache')
mkdirSync(cache, { recursive: true })
const archivePath = join(cache, archive)

// The published checksum list is the authority; a cached archive is trusted
// only after it matches it again.
const sums = (await download('SHASUMS256.txt')).toString('utf8')
const expected = sums.split('\n').map(line => line.trim().split(/\s+/u)).find(([, file]) => file === archive)?.[0]
if (expected === undefined) throw new Error(`${archive} is not listed in SHASUMS256.txt for v${version}`)

let bytes = existsSync(archivePath) ? readFileSync(archivePath) : undefined
if (bytes === undefined || createHash('sha256').update(bytes).digest('hex') !== expected) {
  console.log(`runtime: downloading ${archive}`)
  bytes = await download(archive)
  const actual = createHash('sha256').update(bytes).digest('hex')
  if (actual !== expected) throw new Error(`${archive}: sha256 ${actual} does not match published ${expected}`)
  writeFileSync(archivePath, bytes)
}

const staging = join(desktop, 'runtime', 'current')
rmSync(staging, { recursive: true, force: true })
mkdirSync(join(staging, dirname(target)), { recursive: true })
const TAR_BIN = process.platform === 'win32'
  ? join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')
  : 'tar'
// bsdtar reads gzip, xz and zip archives alike; only the binary is extracted.
execFileSync(TAR_BIN, ['-xf', archivePath, '-C', staging, '--strip-components', String(binary.split('/').length - 1), binary], { stdio: 'inherit' })
const extracted = join(staging, binary.split('/').at(-1))
if (extracted !== join(staging, target)) {
  execFileSync('mv', [extracted, join(staging, target)])
}
if (platform !== 'win32') chmodSync(join(staging, target), 0o755)
writeFileSync(join(staging, 'RUNTIME'), `node ${version} ${platform}-${arch}\n`)
console.log(`runtime: node ${version} ${platform}-${arch} ready in ${staging}`)
