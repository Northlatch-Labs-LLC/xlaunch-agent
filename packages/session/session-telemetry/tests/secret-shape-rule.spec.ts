/**
 * The secret-shape rule: credential-shaped spans in outbound records are
 * masked in body and attributes, surrounding text survives, non-string
 * payloads pass structurally intact, the input record is never mutated, and
 * the rule stacks with other `session-telemetry/record` listeners.
 */

import { describe, expect, it } from 'vitest'
import { SECRET_MASK, secretShapeRule } from '../src/secret-shape-rule.ts'
import type { SessionTelemetryRecord } from '../src/index.ts'

function record(body: unknown, attributes: SessionTelemetryRecord['attributes'] = { 'session.id': 's' }): SessionTelemetryRecord {
  return {
    channel: 'ledger',
    time: 0,
    severity: 'info',
    attributes,
    body,
  }
}

describe('secretShapeRule', () => {
  it('masks an OpenAI-shaped key in message text, preserving the surrounding sentence', () => {
    const out = secretShapeRule(record({ text: 'the key is sk-fixture1234567890ab ok' }), () =>
      record({ text: 'the key is sk-fixture1234567890ab ok' }))
    expect((out.body as { text: string }).text).toBe(`the key is ${SECRET_MASK} ok`)
  })

  it('masks github, npm, slack, AWS, Google, and Bearer shapes', () => {
    const text = [
      'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2',
      'npm_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5',
      'xoxb-123456789-abcdef',
      'AKIA' + 'IOSFODNN7EXAMPLE',
      'AIza' + 'SyA1234567890abcdefghijklmnopqrstuv',
      'Bearer abcdefghijklmnopqrstuvwxyz012345',
    ].join(' | ')
    const out = secretShapeRule(record({ text }), () => record({ text }))
    expect((out.body as { text: string }).text).not.toContain('ghp_')
    expect((out.body as { text: string }).text).not.toContain('npm_')
    expect((out.body as { text: string }).text).not.toContain('xoxb-')
    expect((out.body as { text: string }).text).not.toContain('AKIA')
    expect((out.body as { text: string }).text).not.toContain('AIza')
    expect((out.body as { text: string }).text).not.toContain('abcdefghijklmnopqrstuvwxyz012345')
    expect((out.body as { text: string }).text.split(SECRET_MASK).length - 1).toBe(6)
  })

  it('leaves ordinary text untouched', () => {
    const text = 'sk topic: ask-leader about the npm registry — nothing secret here'
    const out = secretShapeRule(record({ text }), () => record({ text }))
    expect(out.body).toEqual({ text })
  })

  it('redacts string attributes and walks nested arrays and objects', () => {
    const inner = record({
      nested: [{ deep: 'token sk-fixture1234567890ab' }],
      count: 3,
      flag: true,
      nil: null,
    }, { 'session.id': 's', url: 'https://x/?api_key=sk-fixture1234567890ab' })
    const out = secretShapeRule(inner, () => inner)
    const body = out.body as { nested: { deep: string }[]; count: number; flag: boolean; nil: null }
    expect(body.nested[0]!.deep).toBe(`token ${SECRET_MASK}`)
    expect(body.count).toBe(3)
    expect(body.flag).toBe(true)
    expect(body.nil).toBeNull()
    expect(out.attributes.url).toContain(SECRET_MASK)
  })

  it('never mutates the record handed in', () => {
    const inner = record({ text: 'sk-fixture1234567890ab' })
    secretShapeRule(inner, () => inner)
    expect((inner.body as { text: string }).text).toBe('sk-fixture1234567890ab')
  })

  it('stacks: transforms next()\'s return rather than replacing other rules', () => {
    const inner = record({ text: 'sk-fixture1234567890ab' })
    const out = secretShapeRule(inner, () => ({ ...inner, severity: 'warn' }))
    expect(out.severity).toBe('warn')
    expect((out.body as { text: string }).text).toBe(`the key is ${SECRET_MASK}`.replace('the key is ', ''))
  })
})
