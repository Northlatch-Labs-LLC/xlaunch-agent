/**
 * Sensitive-read policy for the sandboxed filesystem.
 *
 * The mutation fence (`checkedTarget`) contains writes; until now reads passed
 * through untouched in every mode, so one model-directed tool call could read
 * the harness credential store, a root `.env`, or an SSH private key into the
 * session — where it persists in the session log and transmits to the LLM
 * endpoint. This module fences those reads: matching targets are refused with
 * the same structured `FS_SANDBOX_DENIED` the write fence throws, unless the
 * deployment explicitly opted out via `XLAUNCH_REDACT_SENSITIVE_READS=0`.
 *
 * The fence is deny-by-path-shape, applied to the canonical target key after
 * resolution, so symlinks and `..` traversal cannot slip past it. It is
 * containment for this threat model, not a kernel boundary — the same
 * disclaimer as the write fence applies.
 *
 * @module sensitive-reads
 */

/** Directory names that mark a credential store or key material wherever they appear. */
const SENSITIVE_DIR_NAMES = new Set(['.ssh'])

/** File basenames (exact, case-sensitive) whose content is credential-shaped. */
const SENSITIVE_BASENAMES = new Set([
  '.credentials.yaml',
  '.env',
  '.npmrc',
  '.netrc',
  '.git-credentials',
  '.aws',
  'credentials',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
])

/** File suffixes that mark key material regardless of basename. */
const SENSITIVE_SUFFIXES = ['.pem', '.p12', '.pfx', '.kdbx']

/**
 * Whether the sensitive-read fence is active. Default ON; an explicit
 * `XLAUNCH_REDACT_SENSITIVE_READS=0` (or `false`) opts the deployment out.
 * @returns `true` when sensitive path reads should be redacted or blocked.
 */
export function sensitiveReadsEnabled(): boolean {
  const value = process.env.XLAUNCH_REDACT_SENSITIVE_READS
  return !(value === '0' || value === 'false')
}

/**
 * Decide whether a canonical filesystem path targets credential material.
 * @param targetKey - the canonical absolute path (a `resolve()`d target key).
 * @returns `true` if `targetKey` points to protected key or credential material.
 */
export function isSensitivePath(targetKey: string): boolean {
  // targetKey is a realpath, so its separators are native to the host
  // (backslashes on Windows): split on both, and compare basenames
  // case-insensitively because NTFS lookups are case-insensitive — an
  // `.ENV` must fence exactly like `.env`.
  const segments = targetKey.split(/[\\/]+/)
  const basename = (segments[segments.length - 1] ?? '').toLowerCase()
  if (SENSITIVE_BASENAMES.has(basename)) return true
  if (segments.some(segment => SENSITIVE_DIR_NAMES.has(segment.toLowerCase()))) return true
  if (SENSITIVE_SUFFIXES.some(suffix => basename.endsWith(suffix))) return true
  // A sibling of the store (`.credentials.yaml.key`-style sidecars) is treated
  // as sensitive when it shares the prefix before the first dot.
  if (basename.startsWith('.credentials.')) return true
  return false
}
