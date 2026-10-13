/**
 * Structural secret redaction for settings values. `role('secret')` fields are
 * removed from a value before it crosses a wire boundary; a sidecar records
 * each schema-declared secret position and whether it currently holds a value,
 * so a configuration surface can render a write-only input without ever
 * receiving the secret itself.
 *
 * Redaction fails closed: a redacted view shows only what the schema declares.
 * Every object key the schema does not declare at its position — a key from an
 * out-of-grammar section, or left by an older grammar revision — is omitted
 * from the view entirely, never carried across the wire unjudged. The stored
 * document is never touched, so declared secret values survive every write
 * path regardless of what the view withheld.
 * @module @xlaunch/settings/redact
 */

import type z from '@xlaunch/schemastery'

/**
 * Minimal structural view of a live schemastery node. Only the relations the
 * redactor walks are named; everything else on the instance is ignored.
 */
interface SchemaNode {
  type?: string
  /** The metadata the structural checks read; each field is narrowed on use. */
  meta?: { role?: unknown; required?: unknown; pattern?: unknown }
  /** `object` properties, keyed by property name. */
  dict?: Record<string, SchemaNode>
  /** `dict`/`array` element schema, and the schema a `transform` wraps. */
  inner?: SchemaNode
  /** `union`, `intersect` and `tuple` member schemas. */
  list?: SchemaNode[]
  /** The fixed value of a `const` node. */
  value?: unknown
}

/**
 * Whether any node under this one declares a secret. Used where the walker
 * cannot pair a value with the branch that validated it.
 */
function declaresSecret(node: SchemaNode | undefined, seen = new Set<SchemaNode>()): boolean {
  if (node === undefined || seen.has(node)) return false
  seen.add(node)
  if (node.meta?.role === 'secret') return true
  if (declaresSecret(node.inner, seen)) return true
  if (node.list?.some(member => declaresSecret(member, seen)) === true) return true
  return Object.values(node.dict ?? {}).some(child => declaresSecret(child, seen))
}

/** One schema-declared secret position inside a redacted value. */
export interface RedactedSecret {
  /** Path from the section root to the removed field (concrete dict keys and array indexes included). */
  path: string[]
  /** Whether the field held a value before redaction. */
  set: boolean
}

/** A value with every `role('secret')` field removed, plus the removal record. */
export interface RedactedValue {
  /** Detached copy of the input with secret fields absent. */
  value: unknown
  /**
   * Every reachable secret position: object properties always (even unset, so
   * a form knows the slot exists), dict entries and array items only where the
   * value has them.
   */
  secrets: RedactedSecret[]
}

/** Whether a value is a plain data object the walker may recurse into. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Whether this node's structure admits the value, judged without running any
 * resolver: every check is a relaxation of the resolver's own throw conditions,
 * so a value a member schema accepts in resolution also admits structurally.
 * Nodes the structure cannot judge (intersect, lazy, unknown types) admit
 * nothing, which can only shrink the candidate set of {@link unionBranchOf} and
 * end in the whole-value withholding — never in a wrong per-field walk.
 */
function structurallyAdmits(node: SchemaNode | undefined, value: unknown, seen: Set<SchemaNode>): boolean {
  if (node === undefined) return false
  if (seen.has(node)) return true
  seen.add(node)
  try {
    switch (node.type) {
      case 'const': return deepEquals(value, node.value)
      case 'string': {
        if (typeof value !== 'string') return false
        const pattern = node.meta?.pattern
        if (isRecord(pattern) && typeof pattern.source === 'string') {
          if (!new RegExp(pattern.source, typeof pattern.flags === 'string' ? pattern.flags : undefined).test(value)) return false
        }
        return true
      }
      case 'number': return typeof value === 'number'
      case 'boolean': return typeof value === 'boolean'
      case 'object': {
        if (!isRecord(value)) return false
        return Object.entries(node.dict ?? {}).every(([key, child]) => {
          const entry = value[key]
          // A required property refuses null and absent input before its own
          // resolver runs; anything else inherits the container's admission.
          if (entry === undefined || entry === null) return child.meta?.required !== true
          return structurallyAdmits(child, entry, seen)
        })
      }
      case 'dict':
        return isRecord(value) && Object.values(value).every(entry => structurallyAdmits(node.inner, entry, seen))
      case 'array':
        return Array.isArray(value) && value.every(entry => structurallyAdmits(node.inner, entry, seen))
      case 'union':
        return node.list?.some(member => structurallyAdmits(member, value, seen)) === true
      // A transform accepts exactly what the schema it wraps accepts; the walk
      // itself still refuses a transform, whose output is the callback's shape.
      case 'transform': return structurallyAdmits(node.inner, value, seen)
      default: return false
    }
  } finally {
    seen.delete(node)
  }
}

/** Whether two JSON-shaped values are equal, for `const` discrimination. */
function deepEquals(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

/**
 * The one union member whose structure admits the value, or undefined when zero
 * or several do — the walker then cannot tell which branch a value took.
 */
function unionBranchOf(node: SchemaNode, value: unknown): SchemaNode | undefined {
  const admitting = (node.list ?? []).filter(member => structurallyAdmits(member, value, new Set()))
  return admitting.length === 1 ? admitting[0] : undefined
}

/**
 * Store a JSON key as the rebuilt object's own data property. Plain assignment
 * treats the valid JSON key `__proto__` as the prototype setter: the key would
 * vanish from the redacted view and change the object's prototype instead.
 */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true })
}

/**
 * Withhold a value the walker cannot judge field by field: the position's
 * shape is unknown (no declared relation, an ambiguous union, a value that is
 * not the container the schema declares), so nothing of it crosses the wire.
 * When a secret is declared anywhere beneath the position, the whole value is
 * also recorded as one secret slot so a form keeps its write-only input.
 * @returns `undefined` — the withheld value never reaches the redacted view.
 */
function withholdWhole(node: SchemaNode, value: unknown, path: string[], secrets: RedactedSecret[]): undefined {
  if (declaresSecret(node)) secrets.push({ path, set: value !== undefined })
  return undefined
}

function walk(node: SchemaNode | undefined, value: unknown, path: string[], secrets: RedactedSecret[]): unknown {
  if (node === undefined) {
    // Fail closed: without a declared relation nothing at this position can be
    // judged, so no value of it crosses the wire (absent stays absent).
    return undefined
  }
  if (node.meta?.role === 'secret') {
    secrets.push({ path, set: value !== undefined })
    return undefined
  }
  switch (node.type) {
    case 'object': {
      if (value === undefined) {
        // Absent: no container is invented, but the declared property walk
        // still runs so an unset secret slot is enumerated for the form.
        for (const [key, child] of Object.entries(node.dict ?? {})) {
          walk(child, undefined, [...path, key], secrets)
        }
        return undefined
      }
      if (!isRecord(value)) {
        withholdWhole(node, value, path, secrets)
        return undefined
      }
      const rebuilt: Record<string, unknown> = {}
      // Fail closed: only declared properties are rebuilt. A key the schema
      // does not declare at this position — an out-of-grammar section (e.g.
      // `headers` on an stdio server), a stale key from an older grammar — is
      // omitted from the view entirely rather than carried across the wire
      // unjudged. The input record is never touched.
      for (const [key, child] of Object.entries(node.dict ?? {})) {
        const stripped = walk(child, value[key], [...path, key], secrets)
        if (stripped !== undefined) setOwn(rebuilt, key, stripped)
      }
      return rebuilt
    }
    case 'dict': {
      if (value === undefined) return undefined
      // A non-record where the schema declares a dict — an array or scalar a
      // hand-edited document left behind — has no entries the inner schema
      // declared, so the whole value is withheld.
      if (!isRecord(value)) {
        withholdWhole(node, value, path, secrets)
        return undefined
      }
      const rebuilt: Record<string, unknown> = {}
      for (const [key, entry] of Object.entries(value)) {
        const stripped = walk(node.inner, entry, [...path, key], secrets)
        if (stripped !== undefined) setOwn(rebuilt, key, stripped)
      }
      return rebuilt
    }
    case 'array': {
      if (value === undefined) return undefined
      // A non-list where the schema declares an array is withheld whole; the
      // elements no schema declared must not ride the wire.
      if (!Array.isArray(value)) {
        withholdWhole(node, value, path, secrets)
        return undefined
      }
      return value.map((entry, index) => walk(node.inner, entry, [...path, String(index)], secrets))
    }
    case 'union': {
      // The redactor never runs a resolver, so it cannot ask a union which
      // branch a value took. When the structure leaves exactly one candidate,
      // the branch is known and the walk descends into it — rebuilding the
      // value from that branch's declared keys alone. Anything ambiguous, or
      // no member at all, admits nothing the schema declared about this
      // value's shape: the whole value is withheld, and recorded as one
      // secret position when a secret sits beneath.
      const branch = unionBranchOf(node, value)
      if (branch !== undefined) return walk(branch, value, path, secrets)
      withholdWhole(node, value, path, secrets)
      return undefined
    }
    default:
      // An intersection, tuple, or transform does not say which shape a value
      // took, so a secret declared anywhere beneath one cannot be removed field
      // by field. The whole value is withheld and recorded as one secret
      // position: a form loses a field it could have shown, and no secret
      // crosses the wire.
      if (declaresSecret(node)) {
        secrets.push({ path, set: value !== undefined })
        return undefined
      }
      return value
  }
}

/**
 * Remove every `role('secret')` field a schema declares from a value, and omit
 * every key the schema does not declare. The walker follows `object`, `dict`,
 * and `array` containers; an object is rebuilt from its declared properties
 * alone, so an undeclared key — an out-of-grammar section, a stale key from an
 * older grammar revision — never reaches the redacted view. A value that is
 * not the container its position declares, a dict or array whose relation
 * names no element shape, and a union that no member (or several) admits
 * structurally are withheld whole, because the walker cannot tell which
 * declared shape their contents took. A union descends into the one member
 * whose structure admits the value — judged on the schema alone, never by
 * running a resolver — so a secret beneath a discriminated union is removed
 * field by field. When a secret sits beneath an intersection, tuple, or
 * transform, the whole value is withheld and recorded as one secret position,
 * because the walker cannot tell which shape the value took; model a secret on
 * a plain field to keep its siblings visible. The input is never mutated and
 * the withheld keys stay in it: redaction is a read-side view, so stored
 * declared values survive every write path.
 * @param schema - live schemastery schema describing the value.
 * @param value - the value to strip; `undefined` yields an empty record with
 *   object-property secret slots still enumerated.
 * @returns the stripped detached value and the ordered secret positions.
 */
export function redactSecrets(schema: z<never>, value: unknown): RedactedValue {
  const secrets: RedactedSecret[] = []
  const stripped = walk(schema, value, [], secrets)
  return { value: stripped, secrets }
}
