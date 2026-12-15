/**
 * A ready-made `session-telemetry/record` rule that masks credential-shaped
 * substrings in every outbound record before it reaches the backend.
 *
 * The coordinator ships NO rules by design (exported data is as clean as the
 * rules a deployment mounts); this export gives a deployment the
 * secret-shape pass in one line instead of each deployment re-deriving the
 * pattern set from the harness doctrine. It is not mounted by any shipped
 * composition — mounting it is the deployment's explicit choice.
 *
 * The matcher walks strings inside the record body and attributes and
 * replaces matched spans with a fixed marker, preserving surrounding text so
 * records stay readable. Unknown key shapes pass through; this is a
 * best-effort net for ACCIDENTAL exfiltration, not a parser for every
 * provider's credential grammar — the sensitive-read fence is the structural
 * control, and this rule is its downstream backstop.
 *
 * @module secret-shape-rule
 */

import type { SessionTelemetryRecord } from './index.ts'

/** Patterns matched as credential material. Order is irrelevant; every match masks. */
const SECRET_PATTERNS: readonly RegExp[] = [
  // OpenAI-shaped keys and their common prefixes
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  // GitHub tokens (classic and fine-grained)
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  // npm granular/automation tokens
  /\bnpm_[A-Za-z0-9]{30,}\b/g,
  // Slack, AWS access keys, Google API keys
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[A-Z0-9]{16}\b/g,
  /\bAIza[A-Za-z0-9_-]{30,}\b/g,
  // Bearer / basic authorization values
  /\bBearer\s+[\w.~+/]{16,}/gi,
]

/** The replacement marker — fixed shape, no length hint about what was masked. */
export const SECRET_MASK = '[REDACTED]'

function redactString(value: string): string {
  let out = value
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, SECRET_MASK)
  }
  return out
}

function redactDeep(value: unknown, depth: number): unknown {
  if (depth > 12) return value
  if (typeof value === 'string') return redactString(value)
  if (Array.isArray(value)) return value.map(item => redactDeep(item, depth + 1))
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = redactDeep(item, depth + 1)
    }
    return out
  }
  return value
}

/**
 * The rule to mount on `session-telemetry/record`. Transforms `next()`'s
 * return (stacks with other rules), masking credential-shaped spans in the
 * record body and string attributes. The record handed in is never mutated.
 *
 * @param _record - incoming telemetry record before downstream rules run.
 * @param next - downstream rule continuation returning the materialized record.
 * @returns telemetry record with secret-shaped tokens redacted.
 * @example
 * ctx.on('session-telemetry/record', secretShapeRule)
 */
export function secretShapeRule(_record: SessionTelemetryRecord, next: () => SessionTelemetryRecord): SessionTelemetryRecord {
  const inner = next()
  return {
    ...inner,
    attributes: redactDeep(inner.attributes, 0) as SessionTelemetryRecord['attributes'],
    body: redactDeep(inner.body, 0),
  }
}
