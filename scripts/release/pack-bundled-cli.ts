/**
 * Build the self-contained @xlaunch/cli distribution tarball: one npm package
 * that carries its entire dependency closure inside itself, so a customer
 * install needs the registry for nothing at all.
 *
 * This replaces the lockstep family publish as the user-facing distribution
 * path: a release publishes ONE tarball. The per-member family pack
 * (`release:pack`) stays the development and verification unit; its payload
 * install (apps/desktop payload, `scripts/payload.mjs`) is the source of the
 * staged tree, because that tree is already installed and boot-verified as a
 * unit.
 *
 * Why everything ships inside: npm's arborist treats a package with
 * bundleDependencies as the provider of its own dependency tree and never
 * fetches what its bundled members need (verified: a root-level dependency
 * shared with a bundled member is silently not installed). The bundle must
 * therefore be a complete shrinkpack. Platform coverage comes from staging
 * every platform's prebuild variants: node-pty ships all platforms inside one
 * package, and the koffi / sharp / require-builtin variant packages missing
 * from the (darwin-built) payload are fetched from the registry here, at
 * build time, and declared in the manifest — declared bundled packages
 * survive extraction on any platform (EBADPLATFORM only guards registry
 * fetches), and their loaders pick the right variant at runtime.
 */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { capture } from './process.ts'

/** Payload install whose node_modules closure gets bundled. */
const DEFAULT_PAYLOAD = 'apps/desktop/payload/harness'
/** Directory holding the packed family tarballs; the cli tarball is the seed. */
const DEFAULT_FROM = 'dist/npm-xlaunch'
/** Where the bundled tarball lands when `--out` is omitted. */
const DEFAULT_OUTPUT = 'dist/npm-cli-bundled'

/**
 * Variant platforms the product ships. Prebuild packages for other platforms
 * in a base's optionalDependencies (freebsd, openbsd, android, wasm, ia32,
 * big-endian and exotic architectures) are neither fetched nor declared.
 */
const VARIANT_OS = new Set(['darwin', 'linux', 'linuxmusl', 'win32'])
const VARIANT_ARCH = new Set(['x64', 'arm64', 'arm'])
/** ABI tags that can trail a variant name after its arch (linux-arm64-gnu, win32-x64-msvc). */
const VARIANT_ABI = new Set(['gnu', 'msvc'])

/**
 * Whether a variant package name targets a platform this product ships.
 * Names carry their platform in trailing tokens: koffi-linux-x64,
 * sharp-libvips-linuxmusl-arm64, require-builtin-win32-x64-msvc.
 * @param name - variant package name.
 * @returns true when the platform ships.
 */
function shipsVariant(name: string): boolean {
  const tokens = name.slice(name.lastIndexOf('/') + 1).split('-')
  const last = tokens.at(-1)
  if (last !== undefined && VARIANT_ABI.has(last)) tokens.pop()
  const arch = tokens.pop()
  const os = tokens.pop()
  return os !== undefined && arch !== undefined && VARIANT_OS.has(os) && VARIANT_ARCH.has(arch)
}

/**
 * @param directory - directory to list.
 * @returns the directory entries, or an empty array when it does not exist.
 */
function listDirectory(directory: string): string[] {
  return existsSync(directory) ? readdirSync(directory) : []
}

/**
 * Locate the packed cli tarball in the family pack output.
 * @param from - the family pack directory.
 * @returns the absolute tarball path.
 */
function findCliTarball(from: string): string {
  const candidates = listDirectory(from).filter(name => /^xlaunch-cli-\d.*\.tgz$/.test(name))
  const candidate = candidates[0]
  if (candidates.length !== 1 || candidate === undefined) {
    throw new Error(`expected exactly one packed cli tarball in ${from}, found ${candidates.length}; run the family pack first`)
  }
  return join(resolve(from), candidate)
}

/**
 * Read a package manifest from the staged tree.
 * @param bundleRoot - the staging node_modules directory.
 * @param name - package name ('@scope/name' or 'name').
 * @returns the parsed manifest, or undefined when absent.
 */
function readManifest(bundleRoot: string, name: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(readFileSync(join(bundleRoot, ...name.split('/'), 'package.json'), 'utf8')) as Record<string, unknown>
  } catch {
    return undefined
  }
}

/**
 * Fetch one package tarball from the registry and extract it into the staged
 * tree. Used only for platform prebuild variants the darwin-built payload
 * cannot carry; regular dependencies all come from the payload.
 * @param bundleRoot - the staging node_modules directory.
 * @param name - package name to fetch.
 * @param version - exact version to fetch.
 */
function fetchAndStageVariant(bundleRoot: string, name: string, version: string): void {
  const work = mkdtempSync(join(tmpdir(), 'xlaunch-variant-'))
  try {
    capture('npm', ['pack', `${name}@${version}`, '--pack-destination', work, '--silent'])
    const tarball = join(work, `${name.replace('@', '').replace('/', '-')}-${version}.tgz`)
    capture('tar', ['-xzf', tarball, '-C', work])
    const target = join(bundleRoot, ...name.split('/'))
    rmSync(target, { recursive: true, force: true })
    cpSync(join(work, 'package'), target, { recursive: true })
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/**
 * Stage the bundled package: the cli seed extracted, the payload's whole
 * node_modules closure copied in (the cli itself excluded — it is the package
 * root), platform prebuild variants completed, and the manifest completed —
 * every staged package declared and bundled.
 * @param options - resolved option values.
 * @returns the staging directory, package version, and bundled names.
 */
interface StagedBundle {
  stage: string
  version: string
  bundled: string[]
  name: string
}

function stageBundle(options: { from: string; payload: string; as: string }): StagedBundle {
  const tarball = findCliTarball(options.from)
  const closure = join(resolve(options.payload), 'node_modules')
  if (!existsSync(closure)) {
    throw new Error(`no installed payload closure at ${closure}; run scripts/payload.mjs first`)
  }

  const stage = mkdtempSync(join(tmpdir(), 'xlaunch-bundled-cli-'))
  const root = join(stage, 'package')
  const bundleRoot = join(root, 'node_modules')
  mkdirSync(bundleRoot, { recursive: true })
  capture('tar', ['-xzf', tarball, '-C', stage])

  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    name: string
    version: string
    dependencies?: Record<string, string>
    bundleDependencies?: string[]
  }
  const selfShortName = manifest.name.split('/')[1]

  // Version fence: the payload tree is a built artifact that only
  // scripts/payload.mjs refreshes, and bundling a stale one ships old code
  // inside a new version number. Members on the family version line — those
  // with a family-version tarball in the pack directory — must match the seed
  // exactly. Packages on their own version line (the cordis vendor forks, the
  // landlock addon) are exempt: an old number there is their normal version,
  // not staleness.
  const stale: string[] = []
  const familyDir = join(closure, '@xlaunch')
  for (const member of listDirectory(familyDir)) {
    if (member === selfShortName) continue
    if (!existsSync(join(options.from, `xlaunch-${member}-${manifest.version}.tgz`))) continue
    const pkg = readManifest(familyDir, member)
    if (pkg?.version !== manifest.version) {
      stale.push(`@xlaunch/${member}@${typeof pkg?.version === 'string' ? pkg.version : 'none'}`)
    }
  }
  if (stale.length > 0) {
    throw new Error(`payload closure is stale (${stale.length} members not at ${manifest.version}, e.g. ${stale.slice(0, 3).join(', ')}); run apps/desktop: npm run payload first`)
  }

  // Copy the payload closure whole: every scope, every unscoped package.
  for (const entry of listDirectory(closure)) {
    if (entry.startsWith('.')) continue
    if (entry.startsWith('@')) {
      for (const member of listDirectory(join(closure, entry))) {
        if (entry === '@xlaunch' && member === selfShortName) continue
        cpSync(join(closure, entry, member), join(bundleRoot, entry, member), { recursive: true })
      }
      continue
    }
    cpSync(join(closure, entry), join(bundleRoot, entry), { recursive: true })
  }

  const bundled: string[] = []
  /**
   * Collect every staged package, then complete platform variants until the
   * tree is closed: each pass scans optionalDependencies of staged packages
   * and fetches the shipping-platform variants the payload lacks.
   * @returns nothing; mutates the staged tree and `bundled`.
   */
  const collectStaged = (): void => {
    bundled.length = 0
    for (const scope of listDirectory(bundleRoot).filter(name => name.startsWith('@'))) {
      for (const member of listDirectory(join(bundleRoot, scope))) bundled.push(`${scope}/${member}`)
    }
    for (const member of listDirectory(bundleRoot).filter(name => !name.startsWith('@') && !name.startsWith('.'))) {
      bundled.push(member)
    }
  }
  collectStaged()
  for (let round = 0; round < 3; round += 1) {
    const missing: Array<[string, string]> = []
    for (const name of bundled) {
      const pkg = readManifest(bundleRoot, name)
      const optionals = (pkg?.optionalDependencies ?? {}) as Record<string, string>
      for (const [variant, version] of Object.entries(optionals)) {
        if (!shipsVariant(variant)) continue
        if (readManifest(bundleRoot, variant) === undefined) missing.push([variant, version])
      }
    }
    if (missing.length === 0) break
    for (const [name, version] of missing) fetchAndStageVariant(bundleRoot, name, version)
    collectStaged()
  }

  // Declare everything staged. In-family members take the family range; the
  // landlock entry and all third-party packages pin the verified versions.
  manifest.dependencies ??= {}
  for (const name of bundled) {
    const pkg = readManifest(bundleRoot, name)
    const version = typeof pkg?.version === 'string' ? pkg.version : ''
    if (name.startsWith('@xlaunch/') && name !== '@xlaunch/node-addon-landlock-run') {
      manifest.dependencies[name] = `^${manifest.version}`
    } else {
      manifest.dependencies[name] = version
    }
  }
  manifest.bundleDependencies = bundled.sort()
  // The seed's `files: ["lib/*.js"]` allow-list would exclude the staged
  // node_modules from any npm pack; the tarball is written by tar below with
  // default include rules.
  delete (manifest as Record<string, unknown>).files
  // Publish under the sanctioned name when asked; the cli stays inside as the
  // bin target, so `xlaunch` on PATH is unchanged for the installer.
  if (options.as !== manifest.name) {
    const seedName: string = manifest.name
    const { [seedName]: selfRange, ...rest } = manifest.dependencies
    manifest.dependencies = selfRange === undefined ? rest : { [options.as]: selfRange, ...rest }
    manifest.name = options.as
  }
  writeFileSync(join(root, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)

  return { stage, version: manifest.version, bundled: manifest.bundleDependencies, name: manifest.name }
}

/**
 * Pack the staged bundle into the output directory. The tarball is written
 * with tar directly for determinism; the content check verifies every bundled
 * member and every platform variant entered the tarball, since a missing
 * member would otherwise only fail at customer install time.
 * @param stage - staging directory holding `package/`.
 * @param out - absolute output directory.
 * @param version - the family version, for the artifact name.
 * @param bundled - the bundled package names, for the content check.
 * @returns the packed tarball path.
 */
function packBundle(stage: string, out: string, name: string, version: string, bundled: readonly string[]): string {
  mkdirSync(out, { recursive: true })
  const tarball = join(out, `${name.replace('@', '').replace('/', '-')}-${version}.tgz`)
  // Registry-safe tar: plain ustar (no PAX extended headers), no extended
  // attributes, and no AppleDouble `._` metadata entries — the npm registry's
  // upload validator rejects any tarball entry outside `package/`, and macOS
  // tar defaults emit all three.
  capture('tar', [
    '--format=ustar', '--no-xattrs', '--exclude', '.DS_Store', '--exclude', '._*',
    '-czf', tarball, '-C', stage, 'package',
  ], { env: { ...process.env, COPYFILE_DISABLE: '1' } })
  const listing = capture('tar', ['-tzf', tarball])
  const missing = bundled.filter(name => !listing.includes(`package/node_modules/${name}/package.json`))
  if (missing.length > 0) {
    throw new Error(`packed tarball is missing ${missing.length} bundled members, first: ${missing.slice(0, 5).join(', ')}`)
  }
  // Variant completeness: every optionalDependency of every staged package
  // that ships for our platforms must be inside the tarball too.
  const bundleRoot = join(stage, 'package', 'node_modules')
  for (const name of bundled) {
    const pkg = readManifest(bundleRoot, name)
    const optionals = (pkg?.optionalDependencies ?? {}) as Record<string, string>
    for (const [variant] of Object.entries(optionals)) {
      if (!shipsVariant(variant)) continue
      if (readManifest(bundleRoot, variant) === undefined) {
        throw new Error(`platform variant ${variant} of ${name} is not staged`)
      }
    }
  }
  return tarball
}

const { values } = parseArgs({
  options: {
    from: { type: 'string', default: DEFAULT_FROM },
    payload: { type: 'string', default: DEFAULT_PAYLOAD },
    out: { type: 'string', default: DEFAULT_OUTPUT },
    // The sanctioned npm publish (operator decision 2026-10-17) is ONE tarball named
    // @xlaunch/harness, built from this same boot-proven payload tree. The seed
    // stays @xlaunch/cli (it owns bin/xlaunch); `--as` renames the published
    // manifest so the bundle is produced by a script, not a /tmp hand-build.
    as: { type: 'string', default: '@xlaunch/cli' },
  },
})

const bundle = stageBundle({ from: values.from, payload: values.payload, as: values.as })
try {
  const tarball = packBundle(bundle.stage, resolve(values.out), bundle.name, bundle.version, bundle.bundled)
  const bytes = statSync(tarball).size
  console.log(`bundled ${bundle.bundled.length + 1} packages into ${basename(tarball)} (${(bytes / 1024 / 1024).toFixed(1)} MB)`)
  console.log(`publish with: npm publish ${tarball} --tag next`)
} finally {
  rmSync(bundle.stage, { recursive: true, force: true })
}
