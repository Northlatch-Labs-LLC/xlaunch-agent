/**
 * Publish one packed release family from the tarballs the pack step produced.
 *
 * Publication is decided per package against the registry, never from a list of
 * "what this release includes": a version the registry lacks is published, a
 * version whose published tarball has the same integrity is skipped, and a
 * version whose published tarball differs fails the run — that last case means
 * the content changed without a version bump
 * ([rationale](../../.agents/notes/implemented/process/2026-08-10-npm-release-sequences.md)).
 *
 * Skipping on identical integrity is what makes re-running the publish step over
 * the same artifact safe.
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { releaseFamily } from './families.ts'
import { attempt, attemptEchoed, attemptInteractive, capture, isEntry } from './process.ts'
import { packedIdentity, readPublishOrder } from './tarball.ts'

/**
 * Registry codes that answer a write which did not settle, rather than a
 * rejection of what was sent. `E409 Failed to save packument` is the one this
 * sequence actually hits: publishing several packages in a row can outrun the
 * registry's own processing. A rejected payload (`E403` over an existing
 * version, a malformed manifest) never clears on a retry and must surface.
 */
const TRANSIENT_PUBLISH_CODES = ['E409', 'E429', 'E500', 'E502', 'E503', 'E504', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN'] as const

/** How many times one tarball's publish is attempted before the run fails. */
const PUBLISH_ATTEMPTS = 4

/**
 * Shortest gap between two publishes, and the first retry backoff.
 *
 * The registry needs a moment to commit a packument before the next write; back
 * to back publishes are what produce `E409`.
 */
const PUBLISH_SPACING_MS = 2_000

/** How long a landing the origin accepted waits for the CDN's packument view to catch up. */
const SETTLE_WINDOW_MS = 90_000

/** Gap between two registry-state reads while waiting out that window. */
const SETTLE_POLL_MS = 5_000

/**
 * What the registry knows about one version.
 */
export type RegistryState =
  | { readonly kind: 'absent' }
  | { readonly kind: 'present'; readonly integrity: string }

/**
 * Whether a failed publish is worth another attempt.
 * @param output - combined npm output.
 * @returns True when the registry reported a write it did not commit.
 */
function isTransientFailure(output: string): boolean {
  return TRANSIENT_PUBLISH_CODES.some(code => output.includes(`code ${code}`))
}

/**
 * Whether a failed publish was the registry asking for a one-time password.
 * @param output - combined npm output.
 * @returns True when npm printed the browser-authentication flow.
 */
function isEotpFailure(output: string): boolean {
  return output.includes('code EOTP') || output.includes('requires a one-time password')
}

/**
 * Whether a failed publish was the origin rejecting an exact duplicate: the
 * version already exists there, while the packument view this script reads
 * through the CDN can still answer 404 for minutes after a landing. Matching
 * the quoted version keeps every other `E403` — an access or policy rejection,
 * whose message never quotes a version — surfacing as a failure.
 * @param output - combined npm output.
 * @param version - version the tarball declares.
 * @returns True when npm quoted this version in a publish-over rejection.
 */
export function isDuplicateVersionFailure(output: string, version: string): boolean {
  return output.includes(`You cannot publish over the previously published versions: ${version}`)
}

/**
 * The subresource integrity string npm records for a tarball.
 * @param tarball - absolute tarball path.
 * @returns A `sha512-<base64>` string.
 */
function integrityOf(tarball: string): string {
  return `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`
}

/**
 * Read the integrity out of what `npm view <name>@<version> dist.integrity --json` printed.
 *
 * npm answers a `name@version` selector with the field's value for every matching
 * version, encoded as a JSON array even when the selector is an exact version, so a
 * present version arrives as a one-element array. `null` — a field the version
 * lacks — an empty answer, or several distinct values carry no single integrity.
 * @param stdout - stdout of the `npm view` invocation.
 * @returns The `sha512-<base64>` integrity string, or undefined when unreadable.
 */
export function integrityFromViewOutput(stdout: string): string | undefined {
  const parsed: unknown = JSON.parse(stdout)
  const candidates: readonly unknown[] = Array.isArray(parsed) ? parsed : [parsed]
  const reported = candidates.filter((entry): entry is string => typeof entry === 'string' && entry !== '')
  const [integrity, extra] = reported
  return integrity !== undefined && extra === undefined ? integrity : undefined
}

/**
 * Ask the registry whether a version exists, and with what integrity.
 *
 * The answer must be revalidated from the registry origin: npm serves
 * packuments from a CDN that both keeps a freshly published version invisible
 * to ordinary `npm view` calls for a while and negative-caches the 404 of a
 * brand-new package's packument for far longer. When the view answers absent,
 * the origin is therefore asked directly under a cache key nothing has cached
 * before the answer is believed — npm's own PUT landed there.
 * @param name - package name.
 * @param version - package version.
 * @returns The registry state for that version.
 */
async function registryState(name: string, version: string): Promise<RegistryState> {
  const result = attempt('npm', ['view', `${name}@${version}`, 'dist.integrity', '--json', '--prefer-online'])
  if (result.status !== 0) {
    const output = `${result.stdout}${result.stderr}`
    if (output.includes('E404') || output.includes('404 Not Found')) return originState(name, version)
    throw new Error(`npm view ${name}@${version} failed:\n${output}`)
  }
  const integrity = integrityFromViewOutput(result.stdout)
  if (integrity === undefined) {
    throw new Error(`registry reported no dist.integrity for ${name}@${version}`)
  }
  return { kind: 'present', integrity }
}

/** The registry base URL, read once: every publish in this run targets it. */
let registryBase: string | undefined

/**
 * The registry base URL npm itself publishes to.
 * @returns The configured registry without a trailing slash.
 */
function registryOrigin(): string {
  registryBase ??= capture('npm', ['config', 'get', 'registry']).replace(/\/+$/, '')
  return registryBase
}

/**
 * Read one version's state out of a packument body.
 *
 * A version the registry holds carries its `dist.integrity`; a version the
 * body does not name is absent from it.
 * @param body - the packument JSON.
 * @param version - package version to look up.
 * @returns The registry state for that version.
 */
export function stateFromPackumentBody(body: string, version: string): RegistryState {
  const parsed = JSON.parse(body) as { versions?: Record<string, { dist?: { integrity?: string } }> }
  const dist = parsed.versions?.[version]?.dist
  if (dist === undefined) return { kind: 'absent' }
  if (dist.integrity === undefined || dist.integrity === '') {
    throw new Error(`registry packument carries no dist.integrity for ${version}`)
  }
  return { kind: 'present', integrity: dist.integrity }
}

/**
 * Read a version's state straight from the registry origin.
 *
 * The CDN keys its cache on the full URL, so an unknown query parameter forms
 * a key nothing has cached: the read bypasses both the staleness of an update
 * and the negative cache on a packument that did not exist when the CDN last
 * looked — the two ways a just-landed version reads as absent.
 * @param name - package name.
 * @param version - package version.
 * @returns The registry state for that version.
 */
async function originState(name: string, version: string): Promise<RegistryState> {
  const url = `${registryOrigin()}/${encodeURIComponent(name)}?release-verify=${String(Date.now())}`
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (response.status === 404) return { kind: 'absent' }
  if (!response.ok) {
    throw new Error(`registry packument fetch for ${name} answered ${String(response.status)}`)
  }
  return stateFromPackumentBody(await response.text(), version)
}

/**
 * Settle a publish the origin accepted, by verifying what the registry holds.
 *
 * The origin commits a landing before the CDN's packument view serves it — the
 * same lag that can make a pre-check miss a fresh version — so a single read
 * right after a landing can still answer 404 and misreport a success as lost.
 * The run therefore polls the view: once it serves the packument, matching
 * integrity counts the member as settled, and differing integrity fails the
 * run exactly like a pre-publish mismatch.
 * @param tarball - absolute tarball path.
 * @param name - package name the tarball declares.
 * @param version - package version the tarball declares.
 * @param accepted - what the origin did, quoted in the error when the view never catches up.
 */
async function settlePublishedTarball(
  tarball: string,
  name: string,
  version: string,
  accepted: string,
): Promise<void> {
  const local = integrityOf(tarball)
  const polls = Math.floor(SETTLE_WINDOW_MS / SETTLE_POLL_MS)
  for (let poll = 0; poll < polls; poll += 1) {
    if (poll > 0) await sleep(SETTLE_POLL_MS)
    const settled = await registryState(name, version)
    if (settled.kind === 'absent') continue
    if (settled.integrity === local) {
      console.log(`release publish: ${name}@${version} is on the registry with the same content, continuing`)
      return
    }
    throw new Error(
      `${name}@${version} is already published with different content`
      + `\n  registry: ${settled.integrity}\n  packed:   ${local}`
      + '\nBump the version, or investigate why the build is not reproducible.',
    )
  }
  throw new Error(
    `${name}@${version} ${accepted}, but the registry view kept answering 404`
    + ` for ${String(SETTLE_WINDOW_MS)}ms\nThe registry's CDN has not caught up with its origin.`
    + ' Re-run this command when ready: everything already published is skipped.',
  )
}

/**
 * Publish one tarball, retrying a registry write that did not settle.
 *
 * Every retry re-reads the registry first, because `E409` can answer a write
 * that landed anyway: republishing a version that now exists fails permanently,
 * so the same integrity appearing under the failed attempt counts as success.
 * A duplicate-version rejection settles through the same poll-then-verify once
 * the packument view catches up with the origin. A demand for a one-time
 * password hands the terminal to npm's browser authentication — whose pending
 * request only lives while npm itself does — and a clean exit from that
 * publish is the landing's proof, since the write carried the tarball itself.
 * @param tarball - absolute tarball path.
 * @param name - package name the tarball declares.
 * @param version - package version the tarball declares.
 * @param distTag - explicit npm dist-tag, or undefined for npm's `latest` default.
 */
async function publishTarball(
  tarball: string,
  name: string,
  version: string,
  distTag: string | undefined,
): Promise<void> {
  const tagArgs = distTag === undefined ? [] : ['--tag', distTag]
  for (let tries = 1; tries <= PUBLISH_ATTEMPTS; tries += 1) {
    // No --access: every release member declares its own publishConfig, and
    // a command-line flag would override it. check-workspace-constraints
    // requires a public access level on every release member.
    const result = attemptEchoed('npm', ['publish', tarball, ...tagArgs])
    const output = `${result.stdout}${result.stderr}`
    if (result.status === 0) return

    const settled = await registryState(name, version)
    if (settled.kind === 'present' && settled.integrity === integrityOf(tarball)) {
      console.log(`release publish: ${name}@${version} landed despite a reported failure, continuing`)
      return
    }
    if (tries === PUBLISH_ATTEMPTS || !isTransientFailure(output)) {
      if (isDuplicateVersionFailure(output, version)) {
        await settlePublishedTarball(tarball, name, version, 'was rejected as already published')
        return
      }
      if (isEotpFailure(output)) {
        // The registry only honours npm's browser authentication while the npm
        // process that asked for it stays alive, so the retry must run on the
        // operator's own terminal — npm prints the URL, waits for the sign-in,
        // and finishes the publish itself.
        console.log(
          `release publish: ${name}@${version} needs a one-time password.`
          + ' npm now takes over this terminal and prints an authentication URL:'
          + ' open it in a browser and sign in while npm waits.'
          + ' The publish finishes by itself once the browser confirms.',
        )
        await attemptInteractive('npm', ['publish', tarball, ...tagArgs]).then((status) => {
          if (status !== 0) {
            throw new Error(
              `npm publish ${name}@${version} did not complete after browser authentication`
              + ` (exit ${String(status ?? 'signal')}).`
              + ' Re-run this command when ready: everything already published is skipped.',
            )
          }
          // npm's exit is the landing's proof, and no registry read is taken:
          // the PUT carries this tarball, so the registry can only hold content
          // with our integrity — while the read path needs minutes to expose a
          // brand-new packument, long enough to misreport success as lost.
          console.log(`release publish: ${name}@${version} published after browser authentication`)
        })
        return
      }
      throw new Error(`npm publish ${name}@${version} failed:\n${output}`)
    }
    const backoff = PUBLISH_SPACING_MS * 2 ** (tries - 1)
    console.log(
      `release publish: ${name}@${version} hit a transient registry failure`
      + ` (attempt ${String(tries)} of ${String(PUBLISH_ATTEMPTS)}), retrying in ${String(backoff)}ms`,
    )
    await sleep(backoff)
  }
}

/**
 * The in-family dependencies of one member whose absence would make THIS
 * member unresolvable: `dependencies` and `peerDependencies` (npm 7+ installs
 * peers), never `optionalDependencies` (npm skips an unresolvable optional).
 * @param manifest - the packed tarball's own manifest.
 * @param family - every member name in this run's packed directory.
 * @returns the family names this member hard-depends on.
 */
export function hardFamilyDependencies(
  manifest: {
    dependencies?: Record<string, string>
    peerDependencies?: Record<string, string>
    optionalDependencies?: Record<string, string>
  },
  family: ReadonlySet<string>,
): string[] {
  return [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {})]
    .filter(name => family.has(name))
}

/** The packed manifest beside {@link packedIdentity}, for dependency gating. */
function packedManifest(tarball: string): {
  name: string
  version: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
} {
  return JSON.parse(capture('tar', ['-xzOf', tarball, 'package/package.json'])) as {
    name: string
    version: string
    dependencies?: Record<string, string>
    peerDependencies?: Record<string, string>
  }
}

/** One member the run could not publish (a hard failure at its own publish). */
interface FailedMember {
  readonly name: string
  readonly version: string
  readonly tarball: string
  readonly reason: string
}

/** One member not attempted because an in-family dependency failed or deferred. */
interface DeferredMember {
  readonly name: string
  readonly version: string
  readonly tarball: string
  readonly blocking: readonly string[]
}

/** Publish the family named by `--family` from the directory named by `--from`. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { family: { type: 'string' }, from: { type: 'string' } },
    allowPositionals: false,
  })
  if (values.family === undefined || values.from === undefined) {
    throw new Error('usage: publish.ts --family <xlaunch|vendor> --from <packed directory>')
  }

  const family = releaseFamily(values.family)
  const directory = resolve(process.cwd(), values.from)

  // Every entry in the order settles as published, already present, failed, or
  // deferred behind a failed dependency. The order is dependency-first
  // (release:verify resolves it), so a dependency's failure is always known
  // before its dependent arrives: nothing publishes while it would resolve
  // against a missing in-family version, and the public install tree stays
  // coherent at every moment of a partially-failed run.
  const order = readPublishOrder(directory)
  const total = String(order.length)
  const packed = order.map((filename) => {
    const tarball = join(directory, filename)
    return { tarball, manifest: packedManifest(tarball) }
  })
  const familyNames = new Set(packed.map(entry => entry.manifest.name))
  const memberDeps = new Map(packed.map(entry =>
    [entry.manifest.name, hardFamilyDependencies(entry.manifest, familyNames)] as const,
  ))
  let published = 0
  let skipped = 0
  const failed: FailedMember[] = []
  const deferred: DeferredMember[] = []
  const blockedNames = new Set<string>()
  for (const [index, filename] of order.entries()) {
    const progress = `[${String(index + 1)}/${total}]`
    const tarball = join(directory, filename)
    const { name, version } = packedIdentity(tarball)
    const blocking = (memberDeps.get(name) ?? []).filter(dep => blockedNames.has(dep))
    if (blockedNames.has(name) || blocking.length > 0) {
      blockedNames.add(name)
      deferred.push({ name, version, tarball, blocking })
      console.log(`release publish: ${progress} ${name}@${version} deferred (a dependency failed; reported at end)`)
      continue
    }
    const state = await registryState(name, version)
    if (state.kind === 'present') {
      const local = integrityOf(tarball)
      if (state.integrity !== local) {
        throw new Error(
          `${name}@${version} is already published with different content`
          + `\n  registry: ${state.integrity}\n  packed:   ${local}`
          + '\nBump the version, or investigate why the build is not reproducible.',
        )
      }
      console.log(`release publish: ${progress} ${name}@${version} already published, skipping`)
      skipped += 1
      continue
    }
    // Space out the writes: the gap belongs between publishes, so a run that
    // only skips does not wait at all.
    if (published > 0) await sleep(PUBLISH_SPACING_MS)
    try {
      await publishTarball(tarball, name, version, family.distTagForVersion(version))
    } catch (error: unknown) {
      // One unwritable member must not strand the rest of the family: record
      // it, defer its dependents, and keep going.
      const reason = error instanceof Error
        ? error.message.split('\n').find(line => line !== '') ?? String(error)
        : String(error)
      failed.push({ name, version, tarball, reason })
      blockedNames.add(name)
      console.log(`release publish: ${progress} ${name}@${version} FAILED — continuing, reported at end`)
      continue
    }
    console.log(`release publish: ${progress} ${name}@${version} published`)
    published += 1
  }

  console.log(
    `release publish: family ${family.id}, ${total} member(s),`
    + ` ${String(published)} published, ${String(skipped)} already present`
    + (failed.length > 0 ? `, ${String(failed.length)} FAILED` : '')
    + (deferred.length > 0 ? `, ${String(deferred.length)} deferred` : ''),
  )
  if (failed.length === 0 && deferred.length === 0) return
  const lines = [
    'release publish: unresolved members — the family is NOT fully published.'
    + ' Resolve the FAILED member(s), then re-run: everything published is skipped.',
  ]
  for (const member of failed) {
    lines.push(`  FAILED ${member.name}@${member.version} — ${member.reason}`)
    lines.push(`    retry: npm publish ${member.tarball} --tag ${family.distTagForVersion(member.version)}`)
  }
  for (const member of deferred) {
    lines.push(`  DEFERRED ${member.name}@${member.version} — blocked by: ${member.blocking.join(', ')}`)
  }
  throw new Error(lines.join('\n'))
}

if (isEntry(import.meta.url)) await main()
