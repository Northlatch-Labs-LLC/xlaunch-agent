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

  it('never mutates the input and withholds keys outside the schema', () => {
    const input = Object.freeze({
      apiKey: 'frozen',
      extra: Object.freeze({ keep: true }),
    })
    const { value } = redactSecrets(Adapter as z<never>, input)
    expect(input.apiKey).toBe('frozen')
    // Fail closed: `extra` is not a declared property, so it is omitted from
    // the view entirely — and stays intact on the untouched input.
    expect(value).toEqual({})
    expect(Object.hasOwn(value as object, 'extra')).toBe(false)
    expect(input.extra).toEqual({ keep: true })
  })

  it('withholds a container value that is not the shape its position declares', () => {
    const { value, secrets } = redactSecrets(Adapter as z<never>, {
      providers: 'not-a-dict',
      fallbacks: 'not-an-array',
    })
    // Neither mis-shape can be judged field by field, so both are withheld
    // whole; each container declares a secret, so its write-only slot is kept.
    expect(value).toEqual({})
    expect(secrets).toEqual([
      { path: ['apiKey'], set: false },
      { path: ['providers'], set: true },
      { path: ['fallbacks'], set: true },
      { path: ['nested', 'token'], set: false },
    ])
    const plain = redactSecrets(z.object({ tags: z.dict(z.string()) }) as z<never>, { tags: 5 })
    // A container that declares no secret is withheld silently.
    expect(plain).toEqual({ value: {}, secrets: [] })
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

  it('judges every relation of the admitting member: constants, scalars, arrays, dicts, nested objects', () => {
    const Shape = z.object({
      variant: z.union([
        z.object({
          kind: z.const('full'),
          count: z.number(),
          on: z.boolean(),
          mode: z.union([z.const('a'), z.const('b')]),
          tags: z.array(z.string().role('secret')),
          pairs: z.dict(z.string().role('secret')),
          nested: z.object({ token: z.string().role('secret') }),
          name: z.string().required().pattern(/^[a-z]+$/),
        }),
        z.object({ kind: z.const('empty') }),
      ]),
    })
    const { value, secrets } = redactSecrets(Shape as z<never>, {
      variant: { kind: 'full', count: 2, on: true, mode: 'b', tags: ['t'], pairs: { k: 'v' }, nested: { token: 'x' }, name: 'ok' },
    })
    expect(value).toEqual({
      // The array walker keeps a hole where an entry was removed, exactly as
      // the object walker keeps the key with an undefined value.
      variant: { kind: 'full', count: 2, on: true, mode: 'b', tags: [undefined], pairs: {}, nested: {}, name: 'ok' },
    })
    expect(secrets).toEqual([
      { path: ['variant', 'tags', '0'], set: true },
      { path: ['variant', 'pairs', 'k'], set: true },
      { path: ['variant', 'nested', 'token'], set: true },
    ])
  })

  it('refuses members whose scalars, patterns, or containers do not admit the value', () => {
    const Shape = z.object({
      variant: z.union([
        z.object({ kind: z.const('count'), name: z.string().required().pattern(/^[a-z]+$/) }),
        z.object({ kind: z.const('count'), tags: z.array(z.string().role('secret')), pairs: z.dict(z.string().role('secret')) }),
        z.object({ kind: z.const('count'), n: z.number(), flag: z.boolean() }),
      ]),
    })
    const { value, secrets } = redactSecrets(Shape as z<never>, { variant: { kind: 'count', n: 3, flag: true, tags: 'nope', pairs: 5 } })
    // The required-pattern member lacks its field and the container member
    // holds no array and no record where it declares them; the numeric member
    // is the only candidate. Its walk rebuilds the value from its declared
    // keys alone, so the out-of-grammar `tags`/`pairs` scalars are withheld.
    expect(value).toEqual({ variant: { kind: 'count', n: 3, flag: true } })
    expect(secrets).toEqual([])
  })

  it('judges hand-built structural nodes when discriminating raw schema views', () => {
    // A pattern-bearing member refuses a value the pattern rejects, and its
    // pattern metadata carries no flags here.
    const patterned = { type: 'object', dict: { k: { type: 'string', meta: { role: 'secret', pattern: { source: '^[a-z]+$' } } } } }
    const { value, secrets } = redactSecrets({ type: 'union', list: [patterned] } as never, { k: 'BAD' })
    // The single member admits nothing, so the whole value is withheld rather
    // than half-read.
    expect(value).toBeUndefined()
    expect(secrets).toEqual([{ path: [], set: true }])
  })

  it('falls back to whole-value withholding for structural nodes the checks cannot judge', () => {
    const secret = { type: 'string', meta: { role: 'secret' } }
    const dictless = { type: 'object' }
    const listless = { type: 'union' }
    const innerless = { type: 'dict' }
    const arrayMember = { type: 'array', inner: secret }
    const opaque = { type: 'intersect', list: [{ type: 'string' }] }
    // An object member without a dict admits any record, so the pair is
    // ambiguous and the whole value is withheld.
    expect(redactSecrets({ type: 'union', list: [dictless, { type: 'object', dict: { k: secret } }] } as never, { k: 'v' }))
      .toEqual({ value: undefined, secrets: [{ path: [], set: true }] })
    // A list-less union, an inner-less dict, and a non-record array member
    // each refuse only themselves, leaving the judged member to walk.
    expect(redactSecrets({ type: 'union', list: [listless, { type: 'object', dict: { k: secret } }] } as never, { k: 'v' }))
      .toEqual({ value: {}, secrets: [{ path: ['k'], set: true }] })
    expect(redactSecrets({ type: 'union', list: [innerless, { type: 'object', dict: { k: secret } }] } as never, { k: 'v' }))
      .toEqual({ value: {}, secrets: [{ path: ['k'], set: true }] })
    expect(redactSecrets({ type: 'union', list: [arrayMember, { type: 'string' }] } as never, 'shown'))
      .toEqual({ value: 'shown', secrets: [] })
    expect(redactSecrets({ type: 'union', list: [opaque, { type: 'object', dict: { k: secret } }] } as never, { k: 'v' }))
      .toEqual({ value: {}, secrets: [{ path: ['k'], set: true }] })
    expect(redactSecrets({ type: 'union', list: [dictless, { type: 'string' }] } as never, 'shown'))
      .toEqual({ value: 'shown', secrets: [] })
    // An object member refused by a non-record value leaves the string member.
    expect(redactSecrets({ type: 'union', list: [{ type: 'object', dict: { k: secret } }, { type: 'string' }] } as never, 'shown'))
      .toEqual({ value: 'shown', secrets: [] })
    // A secret-bearing union without its member list withholds whole.
    expect(redactSecrets({ type: 'union', dict: { k: secret } } as never, { k: 'v' }))
      .toEqual({ value: undefined, secrets: [{ path: [], set: true }] })
  })

  it('stops a cyclic member check at the node it has already visited', () => {
    const secret = { type: 'string', meta: { role: 'secret' } }
    const cyclic: { type: string; dict: Record<string, unknown> } = { type: 'object', dict: {} }
    cyclic.dict['self'] = cyclic
    cyclic.dict['k'] = secret
    const good = { type: 'object', dict: { k: secret } }
    // The self-referential member admits through the visited-node guard, so
    // the union is ambiguous and the whole value is withheld; no walk descends.
    expect(redactSecrets({ type: 'union', list: [cyclic, good] } as never, { k: 'v', self: { k: 'v' } }))
      .toEqual({ value: undefined, secrets: [{ path: [], set: true }] })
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

  it('withholds the entries of structural nodes missing their relation maps', () => {
    // Fail closed: an inner-less dict or array declares nothing about its
    // entries, so no entry value crosses the wire; a dict-less object keeps
    // none of its keys.
    expect(redactSecrets({ type: 'dict' } as never, { k: 'v' })).toEqual({ value: {}, secrets: [] })
    expect(redactSecrets({ type: 'object' } as never, { k: 'v' })).toEqual({ value: {}, secrets: [] })
    expect(redactSecrets({ type: 'array' } as never, ['v'])).toEqual({ value: [undefined], secrets: [] })
    expect(redactSecrets({ type: 'dict' } as never, undefined)).toEqual({ value: undefined, secrets: [] })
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
