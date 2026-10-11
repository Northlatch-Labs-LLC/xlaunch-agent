import { describe, expect, it } from 'vitest'
import { Context } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
import { redactSecrets } from '../src/index.ts'
import { MemorySettings } from './memory.ts'

const Profile = z.object({
  apiKey: z.string().role('secret'),
  apiKeyEnv: z.string().role('credential-ref'),
  baseURL: z.string(),
})

const Adapter: z<object> = z.object({
  apiKey: z.string().role('secret'),
  providers: z.dict(Profile),
  fallbacks: z.array(Profile),
  nested: z.object({
    token: z.string().role('secret'),
  }),
})

describe('redactSecrets', () => {
  it('strips secrets from object, dict, and array containers and records each position', () => {
    const { value, secrets } = redactSecrets(Adapter as z<never>, {
      apiKey: 'top-secret',
      providers: {
        openai: { apiKey: 'sk-live', apiKeyEnv: 'OPENAI_API_KEY', baseURL: 'https://x' },
        anthropic: { apiKeyEnv: 'ANTHROPIC_API_KEY' },
      },
      fallbacks: [{ apiKey: 'fb', baseURL: 'https://y' }],
      nested: {},
    })
    expect(value).toEqual({
      providers: {
        openai: { apiKeyEnv: 'OPENAI_API_KEY', baseURL: 'https://x' },
        anthropic: { apiKeyEnv: 'ANTHROPIC_API_KEY' },
      },
      fallbacks: [{ baseURL: 'https://y' }],
      nested: {},
    })
    expect(secrets).toEqual([
      { path: ['apiKey'], set: true },
      { path: ['providers', 'openai', 'apiKey'], set: true },
      { path: ['providers', 'anthropic', 'apiKey'], set: false },
      { path: ['fallbacks', '0', 'apiKey'], set: true },
      { path: ['nested', 'token'], set: false },
    ])
  })

  it('enumerates unset object-property slots without inventing containers', () => {
    const { value, secrets } = redactSecrets(Adapter as z<never>, undefined)
    expect(value).toBeUndefined()
    expect(secrets).toEqual([
      { path: ['apiKey'], set: false },
      { path: ['nested', 'token'], set: false },
    ])
  })

  it('never mutates the input and preserves keys outside the schema', () => {
    const input = Object.freeze({
      apiKey: 'frozen',
      extra: Object.freeze({ keep: true }),
    })
    const { value } = redactSecrets(Adapter as z<never>, input)
    expect(input.apiKey).toBe('frozen')
    expect(value).toEqual({ extra: { keep: true }, nested: undefined } as never)
    expect((value as { extra: unknown }).extra).toEqual({ keep: true })
  })

  it('passes malformed container values through untouched', () => {
    const { value, secrets } = redactSecrets(Adapter as z<never>, {
      providers: 'not-a-dict',
      fallbacks: 'not-an-array',
    })
    expect(value).toEqual({ providers: 'not-a-dict', fallbacks: 'not-an-array' })
    expect(secrets).toEqual([
      { path: ['apiKey'], set: false },
      { path: ['nested', 'token'], set: false },
    ])
  })

  it('treats a secret-role container as one opaque secret leaf', () => {
    const Weird = z.object({ blob: z.object({ inner: z.string() }).role('secret') })
    const { value, secrets } = redactSecrets(Weird as z<never>, { blob: { inner: 'x' } })
    expect(value).toEqual({})
    expect(secrets).toEqual([{ path: ['blob'], set: true }])
  })

  it('drops a dict entry whose entire value is the secret', () => {
    const Tokens = z.object({ tokens: z.dict(z.string().role('secret')) })
    const { value, secrets } = redactSecrets(Tokens as z<never>, { tokens: { a: 'x', b: 'y' } })
    expect(value).toEqual({ tokens: {} })
    expect(secrets).toEqual([
      { path: ['tokens', 'a'], set: true },
      { path: ['tokens', 'b'], set: true },
    ])
  })

  it('descends into the one union member whose structure admits the value', () => {
    const Route = z.object({
      route: z.union([
        z.object({ kind: z.const('local'), token: z.string().role('secret'), dir: z.string().required() }),
        z.object({ kind: z.const('remote'), url: z.string().required() }),
      ]),
    })
    const { value, secrets } = redactSecrets(Route as z<never>, {
      route: { kind: 'local', token: 'hidden', dir: '/tmp' },
    })
    // Only the secret is gone; the sibling fields of the matching branch stay.
    expect(value).toEqual({ route: { kind: 'local', dir: '/tmp' } })
    expect(secrets).toEqual([{ path: ['route', 'token'], set: true }])
  })

  it('descends into a union member through the transform it wraps, then withholds the transform whole', () => {
    const Behind = z.object({
      shaped: z.union([
        z.transform(z.object({ pin: z.string().role('secret') }), value => value),
        z.string(),
      ]),
    })
    const { value, secrets } = redactSecrets(Behind as z<never>, { shaped: { pin: 'hidden' } })
    // The transform's output is the callback's shape, which the walker cannot
    // know, so the matched member is withheld whole rather than walked.
    expect(value).toEqual({})
    expect(secrets).toEqual([{ path: ['shaped'], set: true }])
  })

  it('withholds a whole value when a union branch is ambiguous or opaque', () => {
    const Behind = z.object({
      // Both members admit {key: string}: one names it a secret, one does not.
      ambiguous: z.union([z.object({ key: z.string().role('secret') }), z.object({ key: z.string() })]),
      // An intersection never says which member contributed a field.
      both: z.intersect([z.object({ key: z.string().role('secret') }), z.object({ url: z.string() })]),
      plain: z.union([z.string(), z.number()]),
    })
    const { value, secrets } = redactSecrets(Behind as z<never>, {
      ambiguous: { key: 'hidden' },
      both: { key: 'hidden', url: 'https://x' },
      plain: 'shown',
    })
    // A union with no secret beneath it still passes through.
    expect(value).toEqual({ plain: 'shown' })
    expect(JSON.stringify(value)).not.toContain('hidden')
    expect(secrets).toEqual([
      { path: ['ambiguous'], set: true },
      { path: ['both'], set: true },
    ])
  })

  it('tolerates structural nodes missing their relation maps', () => {
    expect(redactSecrets({ type: 'dict' } as never, { k: 'v' })).toEqual({ value: { k: 'v' }, secrets: [] })
    expect(redactSecrets({ type: 'object' } as never, { k: 'v' })).toEqual({ value: { k: 'v' }, secrets: [] })
    expect(redactSecrets({ type: 'array' } as never, ['v'])).toEqual({ value: ['v'], secrets: [] })
  })
})

describe('describe() layers and redaction', () => {
  const NS = 'adapter'

  async function boot(doc?: Record<string, unknown>) {
    const ctx = new Context()
    await ctx.plugin(MemorySettings, doc === undefined ? undefined : { doc })
    return ctx
  }

  it('exposes detached base and user layers beside the resolved value', async () => {
    const ctx = await boot({ adapter: { baseURL: 'https://user' } })
    const base = { apiKey: 'entry-key', baseURL: 'https://base' }
    ctx.settings.register(NS, Profile, { base })
    const [descriptor] = ctx.settings.describe()
    expect(descriptor?.base).toEqual(base)
    expect(descriptor?.base).not.toBe(base)
    expect(descriptor?.user).toEqual({ baseURL: 'https://user' })
    expect(descriptor?.value).toEqual({ apiKey: 'entry-key', baseURL: 'https://user' })
    ;(descriptor?.user as Record<string, unknown>).baseURL = 'mutated'
    expect(ctx.settings.describe()[0]?.user).toEqual({ baseURL: 'https://user' })
    expect(descriptor?.secrets).toBeUndefined()
  })

  it('keeps a "__proto__" key as own data through the layer clone and merge', async () => {
    // JSON.parse yields "__proto__" as an own key; plain assignment would turn
    // it into the prototype setter instead of data.
    const user = JSON.parse('{"labels":{"__proto__":{"polluted":true},"kept":"user"}}') as Record<string, unknown>
    const ctx = await boot({ adapter: user })
    const base = JSON.parse('{"labels":{"__proto__":{"fromBase":true},"base":"base"}}') as Record<string, unknown>
    ctx.settings.register(NS, z.object({ labels: z.dict(z.any()) }), { base })
    const [descriptor] = ctx.settings.describe()
    const labelsOf = (layer: unknown) => (layer as { labels: Record<string, unknown> }).labels
    // The cloned layers keep the key as data and keep the ordinary prototype.
    for (const [layer, inner] of [[descriptor?.user, { polluted: true }], [descriptor?.base, { fromBase: true }]] as const) {
      const labels = labelsOf(layer)
      expect(Object.getOwnPropertyDescriptor(labels, '__proto__')?.value).toEqual(inner)
      expect(Object.getPrototypeOf(labels)).toBe(Object.prototype)
    }
    // The resolved value also passes the schema, whose dict resolver is the
    // vendored schemastery's and assigns keys plainly; what this package owns is
    // that the ordinary keys merge and nothing reaches Object.prototype.
    expect(labelsOf(descriptor?.value)).toMatchObject({ base: 'base', kept: 'user' })
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined()
  })

  it('omits the layers when neither a base nor a user section exists', async () => {
    const ctx = await boot()
    ctx.settings.register(NS, Profile)
    const [descriptor] = ctx.settings.describe()
    expect(descriptor).not.toHaveProperty('base')
    expect(descriptor).not.toHaveProperty('user')
  })

  it('describes a section that became malformed after registration as having no user layer', async () => {
    const ctx = await boot({ adapter: { baseURL: 'https://user' } })
    const provider = ctx.get('settings') as MemorySettings
    ctx.settings.register(NS, Profile, { base: { baseURL: 'https://base' } })
    provider.pushExternal({ adapter: 5 })
    const [descriptor] = ctx.settings.describe()
    expect(descriptor).not.toHaveProperty('user')
    // The malformed publish kept the last good resolved value.
    expect(descriptor?.value).toEqual({ baseURL: 'https://user' })
  })

  it('redacts a descriptor that has neither base nor user layer', async () => {
    const ctx = await boot()
    ctx.settings.register(NS, Profile)
    const [descriptor] = ctx.settings.describe({ redactSecrets: true })
    expect(descriptor).not.toHaveProperty('base')
    expect(descriptor).not.toHaveProperty('user')
    expect(descriptor?.secrets).toEqual([{ path: ['apiKey'], set: false }])
  })

  it('redacts every layer and enumerates secret slots under redactSecrets', async () => {
    const ctx = await boot({ adapter: { apiKey: 'user-key', baseURL: 'https://user' } })
    ctx.settings.register(NS, Profile, { base: { apiKey: 'entry-key' } })
    const [descriptor] = ctx.settings.describe({ redactSecrets: true })
    expect(descriptor?.value).toEqual({ baseURL: 'https://user' })
    expect(descriptor?.base).toEqual({})
    expect(descriptor?.user).toEqual({ baseURL: 'https://user' })
    expect(descriptor?.secrets).toEqual([{ path: ['apiKey'], set: true }])
    const [verbatim] = ctx.settings.describe()
    expect(verbatim?.value).toEqual({ apiKey: 'user-key', baseURL: 'https://user' })
  })
})
