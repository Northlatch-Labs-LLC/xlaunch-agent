/**
 * Configuration for the Xlaunch Gateway adapter. The shipped route lives at the
 * section root — one address, one credential, one model list — and hand-declared
 * routes live beside it under `providers`, each carrying the same fields plus
 * the wire protocol it speaks.
 *
 * The protocol union is load-bearing beyond validation: the Models page reads
 * it out of this schema at `providers.<any>.api` to fill its protocol control,
 * and treats an absent union as "this adapter cannot serve a declared route",
 * which disables the entry point. A protocol listed here must therefore be one
 * the adapter actually speaks.
 *
 * @module @xlaunch/llm-gateway/config
 */

import z from '@xlaunch/schemastery'
import { RetryPolicySchema } from '@xlaunch/llm'
import type { RetryPolicyConfig } from '@xlaunch/llm'
import { ANTHROPIC_PROTOCOL } from '@xlaunch/llm-anthropic'
import { GEMINI_PROTOCOL } from '@xlaunch/llm-gemini'

/** The route the shipped profile at the section root owns. */
export const GATEWAY_PROVIDER = 'xlaunch'

/** The settings namespace this adapter reads and the Models page writes. */
export const GATEWAY_SETTINGS_NS = 'llm-gateway'

/** The section key under which hand-declared routes are stored. */
export const PROVIDERS_KEY = 'providers'

/**
 * The providers the Models page offers before anything is configured: the
 * route ids the Xlaunch Gateway service proxies. A catalog entry carries no
 * endpoint of its own — adding one writes its profile under `providers`, and
 * the route goes live resolving through the section's gateway defaults. The
 * list is the page's dormant vocabulary, so it stays fixed here rather than
 * moving with any deployment's settings document.
 */
export const SHIPPED_PROVIDER_CATALOG: readonly string[] = [
  'amazon-bedrock',
  'ant-ling',
  'anthropic',
  'azure-openai-responses',
  'baseten',
  'cerebras',
  'cloudflare-ai-gateway',
  'cloudflare-workers-ai',
  'deepseek',
  'fireworks',
  'github-copilot',
  'google',
  'google-vertex',
  'groq',
  'huggingface',
  'kimi-coding',
  'minimax',
  'minimax-cn',
  'mistral',
  'moonshotai',
  'moonshotai-cn',
  'nvidia',
  'openai',
  'openai-codex',
  'opencode',
  'opencode-go',
  'openrouter',
  'qwen-token-plan',
  'qwen-token-plan-cn',
  'qwen-token-plan-individual',
  'together',
  'vercel-ai-gateway',
  'xai',
  'xiaomi',
  'xiaomi-token-plan-ams',
  'xiaomi-token-plan-cn',
  'xiaomi-token-plan-sgp',
  'zai',
  'zai-coding-cn',
]

/**
 * Wire protocols a route may name, in the order the page offers them. The
 * Anthropic Messages and Gemini protocols are translated by
 * `@xlaunch/llm-anthropic` and `@xlaunch/llm-gemini`; the adapter dispatches
 * a route naming either through its package.
 */
export const PROTOCOLS = ['openai-chat', ANTHROPIC_PROTOCOL, GEMINI_PROTOCOL] as const

/** One wire protocol this adapter speaks. */
export type GatewayProtocol = typeof PROTOCOLS[number]

/** Protocol applied to a route that declares none, and to the shipped route. */
export const DEFAULT_PROTOCOL: GatewayProtocol = 'openai-chat'

/** Address used when the settings document names none. */
export const DEFAULT_BASE_URL = 'https://gateway.xlaunch.work/v1'

/** Credential reference used when the settings document names none. */
export const DEFAULT_API_KEY_ENV = 'XLAUNCH_API_KEY'

/** Whole-request deadline applied to a route that declares none. */
export const DEFAULT_TIMEOUT_MS = 600_000

/** Capacity applied to a model that declares none. */
export const DEFAULT_CONTEXT_WINDOW = 128_000

/** Output cap applied to a model that declares none. */
export const DEFAULT_MAX_TOKENS = 8192

/** Request modalities applied to a model that declares none. */
export const DEFAULT_INPUT: ('text' | 'image')[] = ['text']

/** Request modalities a declared model may accept. */
const MODALITIES = ['text', 'image'] as const

/**
 * One model a route serves, as declared in settings. Every field except the id
 * is optional, because a settings document may name a model and nothing else;
 * the adapter applies its own default per absent field.
 */
export interface GatewayModelProfile {
  /** Model id sent on the wire and shown in the picker. */
  id: string
  /** Human-readable name; the id stands in when absent. */
  name?: string
  /** Combined request and response capacity in tokens. */
  contextWindow?: number
  /** Per-request output cap applied when a caller names none. */
  maxTokens?: number
  /** Accepted request modalities; text only when absent. */
  input?: ('text' | 'image')[]
  /** Selectable reasoning levels, mapping a level id to its wire spelling. */
  reasoningEfforts?: Record<string, string>
}

/**
 * What a settings document may write for one hand-declared route. The address
 * is the only mandatory field: a declared route is one the adapter ships
 * nothing about, so there is no address to fall back to.
 */
export interface GatewayRouteInput {
  /** Wire protocol this endpoint speaks. */
  api?: GatewayProtocol
  /**
   * Endpoint base address, ending at the version segment. Absent or empty
   * rides the section root's gateway address — a provider the Xlaunch Gateway
   * proxies needs no endpoint of its own.
   */
  baseURL?: string
  /** Credential reference resolved per request; absent means send no Authorization. */
  apiKeyEnv?: string
  /** Route name shown in the Models page; the route id stands in when absent. */
  displayName?: string
  /** Extra headers merged into every request. */
  headers?: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs?: number
  /** Declared models, in picker order. */
  models?: GatewayModelProfile[]
  /** Retry policy this route owns; the registry captures it at registration. */
  retryPolicy?: RetryPolicyConfig
  /** Prompt-cache breakpoint policy for protocols that take explicit markers. */
  cachePolicy?: 'auto' | 'off'
}

/** One route after its defaults are applied. */
export interface ResolvedGatewayRoute {
  /** Wire protocol this endpoint speaks. */
  api: GatewayProtocol
  /** Endpoint base address, ending at the version segment. */
  baseURL: string
  /** Credential reference resolved per request; absent means send no Authorization. */
  apiKeyEnv?: string
  /** Route name shown in the Models page; the route id stands in when absent. */
  displayName?: string
  /** Extra headers merged into every request. */
  headers: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs: number
  /** Declared models, in picker order. */
  models: GatewayModelProfile[]
  /** Retry policy this route owns; the registry captures it at registration. */
  retryPolicy: RetryPolicyConfig
  /** Prompt-cache breakpoint policy; protocols without explicit markers ignore it. */
  cachePolicy: 'auto' | 'off'
}

/** What a settings document or a caller may write; every field is optional. */
export interface GatewayConfigInput {
  /** Gateway base address, ending at the version segment. */
  baseURL?: string
  /** Credential reference resolved per request through the credential store. */
  apiKeyEnv?: string
  /** Route name shown in the Models page. */
  displayName?: string
  /** Extra headers merged into every request. */
  headers?: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs?: number
  /** Declared models, in picker order. */
  models?: GatewayModelProfile[]
  /** Retry policy this route owns; the registry captures it at registration. */
  retryPolicy?: RetryPolicyConfig
  /** Prompt-cache breakpoint policy carried by the shipped route. */
  cachePolicy?: 'auto' | 'off'
  /** Routes declared by hand, keyed by route id. */
  providers?: Record<string, GatewayRouteInput>
}

/** The adapter's complete resolved configuration. */
export interface ResolvedGatewayConfig {
  /** Gateway base address, ending at the version segment. */
  baseURL: string
  /** Credential reference resolved per request through the credential store. */
  apiKeyEnv: string
  /** Route name shown in the Models page. */
  displayName: string
  /** Extra headers merged into every request. */
  headers: Record<string, string>
  /** Whole-request deadline in milliseconds. */
  timeoutMs: number
  /** Declared models, in picker order. */
  models: GatewayModelProfile[]
  /** Retry policy this route owns; the registry captures it at registration. */
  retryPolicy: RetryPolicyConfig
  /** Prompt-cache breakpoint policy carried by the shipped route. */
  cachePolicy: 'auto' | 'off'
  /** Routes declared by hand, keyed by route id. */
  providers: Record<string, ResolvedGatewayRoute>
}

/** Runtime schema for one declared model. */
const modelProfile: z<GatewayModelProfile, GatewayModelProfile> = z.object({
  id: z.string().required(),
  name: z.string(),
  contextWindow: z.number().step(1).min(1),
  maxTokens: z.number().step(1).min(1),
  input: z.array(z.union(MODALITIES)),
  reasoningEfforts: z.dict(z.string()),
})

/**
 * Runtime schema for one hand-declared route. `api` is a union rather than a
 * free string so the Models page can enumerate the protocols on offer instead
 * of asking the user to spell one correctly.
 */
const routeProfile: z<GatewayRouteInput, ResolvedGatewayRoute> = z.object({
  api: z.union(PROTOCOLS).default(DEFAULT_PROTOCOL),
  // An absent address rides the section root's gateway address, which
  // `routeTable` fills in after resolution — a schema default cannot read the
  // sibling field it inherits from.
  baseURL: z.string().default(''),
  apiKeyEnv: z.string().role('credential-ref'),
  displayName: z.string(),
  headers: z.dict(z.string()).default({}),
  timeoutMs: z.number().step(1).min(1).default(DEFAULT_TIMEOUT_MS),
  cachePolicy: z.union(['auto', 'off']).default('auto'),
  models: z.array(modelProfile).default([]),
  retryPolicy: RetryPolicySchema,
})

/** Runtime schema for the whole namespace. */
export const Config: z<GatewayConfigInput, ResolvedGatewayConfig> = z.object({
  baseURL: z.string().default(DEFAULT_BASE_URL),
  apiKeyEnv: z.string().role('credential-ref').default(DEFAULT_API_KEY_ENV),
  displayName: z.string().default('Xlaunch Gateway'),
  headers: z.dict(z.string()).default({}),
  timeoutMs: z.number().step(1).min(1).default(DEFAULT_TIMEOUT_MS),
  models: z.array(modelProfile).default([
    { id: 'auto', name: 'Auto', input: ['text', 'image'] },
    { id: 'fusion', name: 'Fusion' },
  ]),
  retryPolicy: RetryPolicySchema,
  cachePolicy: z.union(['auto', 'off']).default('auto'),
  providers: z.dict(routeProfile).default({}),
})

/**
 * The shipped gateway profile as a route, so callers hold one route shape for
 * every route rather than special-casing the section root.
 * @param config - the resolved section.
 * @returns the section root read as a route.
 */
export function gatewayRoute(config: ResolvedGatewayConfig): ResolvedGatewayRoute {
  return {
    api: DEFAULT_PROTOCOL,
    baseURL: config.baseURL,
    apiKeyEnv: config.apiKeyEnv,
    displayName: config.displayName,
    headers: config.headers,
    timeoutMs: config.timeoutMs,
    models: config.models,
    retryPolicy: config.retryPolicy,
    cachePolicy: config.cachePolicy,
  }
}

/**
 * Every route this configuration activates, in registration order: the shipped
 * gateway first, then each declared route.
 *
 * A `providers` entry keyed `xlaunch` is skipped rather than merged. That name
 * addresses the section root, which the Models page edits at settings path
 * `[]`; honouring a second profile for it would leave two editable addresses
 * for one route and no answer about which one a request used.
 *
 * @param config - the resolved section.
 * @returns route id to resolved route, in registration order.
 */
export function routeTable(config: ResolvedGatewayConfig): Map<string, ResolvedGatewayRoute> {
  const table = new Map<string, ResolvedGatewayRoute>()
  table.set(GATEWAY_PROVIDER, gatewayRoute(config))
  for (const [route, profile] of Object.entries(config.providers)) {
    if (route === GATEWAY_PROVIDER || route.length === 0) continue
    table.set(route, profile.baseURL.length === 0 ? { ...profile, baseURL: config.baseURL } : profile)
  }
  return table
}
