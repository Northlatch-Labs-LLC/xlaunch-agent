/**
 * Structural secret redaction for settings values. `role('secret')` fields are
 * removed from a value before it crosses a wire boundary; a sidecar records
 * each schema-declared secret position and whether it currently holds a value,
 * so a configuration surface can render a write-only input without ever
 * receiving the secret itself.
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

function walk(node: SchemaNode | undefined, value: unknown, path: string[], secrets: RedactedSecret[]): unknown {
  if (node === undefined) return value
  if (node.meta?.role === 'secret') {
    secrets.push({ path, set: value !== undefined })
    return undefined
  }
  switch (node.type) {
    case 'object': {
      const properties = node.dict ?? {}
      const source = isRecord(value) ? value : undefined
      const rebuilt: Record<string, unknown> = {}
      if (source !== undefined) {
        for (const [key, entry] of Object.entries(source)) {
          if (key in properties) continue
          rebuilt[key] = entry
        }
      }
      for (const [key, child] of Object.entries(properties)) {
        const stripped = walk(child, source?.[key], [...path, key], secrets)
        if (stripped !== undefined) rebuilt[key] = stripped
      }
      return source === undefined && Object.keys(rebuilt).length === 0 ? value : rebuilt
    }
    case 'dict': {
      if (!isRecord(value)) return value
      const rebuilt: Record<string, unknown> = {}
      for (const [key, entry] of Object.entries(value)) {
        const stripped = walk(node.inner, entry, [...path, key], secrets)
        if (stripped !== undefined) rebuilt[key] = stripped
      }
      return rebuilt
    }
    case 'array': {
      if (!Array.isArray(value)) return value
      return value.map((entry, index) => walk(node.inner, entry, [...path, String(index)], secrets))
    }
    case 'union': {
      // The redactor never runs a resolver, so it cannot ask a union which
      // branch a value took. When the structure leaves exactly one candidate,
      // the branch is known and the walk descends into it; anything ambiguous
      // falls through to the whole-value rule below.
      if (declaresSecret(node)) {
        const branch = unionBranchOf(node, value)
        if (branch !== undefined) return walk(branch, value, path, secrets)
        secrets.push({ path, set: value !== undefined })
        return undefined
      }
      return value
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
 * Remove every `role('secret')` field a schema declares from a value. The
 * walker follows `object`, `dict`, and `array` containers, and removes a secret
 * declared on a field reachable through them. A union descends into the one
 * member whose structure admits the value — judged on the schema alone, never
 * by running a resolver — so a secret beneath a discriminated union is removed
 * field by field. When no member, or several, admit the value; when the
 * matching member is itself a transform; or when a secret sits beneath an
 * intersection, tuple, or transform, the whole value is withheld and recorded
 * as one secret position, because the walker cannot tell which shape the value
 * took; model a secret on a plain field to keep its siblings visible. The
 * input is never mutated.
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
