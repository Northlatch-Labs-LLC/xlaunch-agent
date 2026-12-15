/**
 * `@xlaunch/llm-gateway` — the adapter behind the Xlaunch LLM seam.
 *
 * It registers the `xlaunch` route, pointed at an Xlaunch Gateway and
 * authenticated with a Pass resolved per request from the credential store,
 * and one further route per entry under `providers`. The Gateway route knows
 * nothing about model vendors — choosing one, rotating keys, tracking quota and
 * failing over are the Gateway's work. A declared route is an OpenAI-compatible
 * endpoint the operator named themselves, and those concerns are theirs.
 *
 * Configure it in `$XLAUNCH_HOME/settings.yaml`:
 *
 *     llm-gateway:
 *       baseURL: https://gateway.xlaunch.work/v1
 *       apiKeyEnv: XLAUNCH_API_KEY
 *       models:
 *         - id: auto
 *           contextWindow: 128000
 *       providers:
 *         nvidia:
 *           api: openai-chat
 *           displayName: NVIDIA NIM
 *           baseURL: https://integrate.api.nvidia.com/v1
 *           apiKeyEnv: NVIDIA
 *           models:
 *             - id: deepseek-ai/deepseek-v4-pro
 *               contextWindow: 131072
 *
 * @module @xlaunch/llm-gateway
 */

import type { Context } from '@xlaunch/cordis'
import { credentialRef } from '@xlaunch/credentials'
import { launchEnvironmentOf } from '@xlaunch/launch-environment'
import type {} from '@xlaunch/settings'
import { LlmError } from '@xlaunch/llm'
import { ANTHROPIC_PROTOCOL } from '@xlaunch/llm-anthropic'
import { GEMINI_PROTOCOL } from '@xlaunch/llm-gemini'
import type {
  AdapterRegistrationHandle,
  DirectoryRegistrationHandle,
  LlmConfigurableProvider,
  LlmDiscoveredModel,
  LlmModelDiscoveryRequest,
} from '@xlaunch/llm'
import { GatewayAdapter } from './adapter.ts'
import type { GatewayAdapterDeps } from './adapter.ts'
import {
  Config,
  DEFAULT_BASE_URL,
  GATEWAY_PROVIDER,
  GATEWAY_SETTINGS_NS,
  PROTOCOLS,
  PROVIDERS_KEY,
  routeTable,
  SHIPPED_PROVIDER_CATALOG,
} from './config.ts'
import type { ResolvedGatewayConfig, ResolvedGatewayRoute } from './config.ts'

export { GatewayAdapter } from './adapter.ts'
export type { GatewayAdapterDeps } from './adapter.ts'
export {
  Config,
  DEFAULT_API_KEY_ENV,
  DEFAULT_BASE_URL,
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_INPUT,
  DEFAULT_MAX_TOKENS,
  DEFAULT_PROTOCOL,
  DEFAULT_TIMEOUT_MS,
  GATEWAY_PROVIDER,
  GATEWAY_SETTINGS_NS,
  PROTOCOLS,
  PROVIDERS_KEY,
  gatewayRoute,
  routeTable,
} from './config.ts'
export type {
  GatewayConfigInput,
  GatewayModelProfile,
  GatewayProtocol,
  GatewayRouteInput,
  ResolvedGatewayConfig,
  ResolvedGatewayRoute,
} from './config.ts'

/** Services this plugin requires before it can register anything. */
export const inject = ['llm']

/** The plugin name the loader reports. */
export const name = 'llm-gateway'

/** One entry of an OpenAI-compatible `GET /models` listing. */
interface WireModelEntry {
  id?: unknown
  /** Some endpoints title their models; most do not. */
  name?: unknown
  /** Context capacity, under each of the spellings the ecosystem uses. */
  context_length?: unknown
  max_model_len?: unknown
  /** Output cap, when the listing discloses one. */
  max_output_tokens?: unknown
}

/**
 * The first positive integer among the candidates, or undefined when none is
 * one. A listing that reports a capacity as null, a string, or zero has not
 * disclosed it, and a fabricated number here would be adopted into a profile.
 * @param candidates - values to consider, in preference order.
 * @returns the disclosed capacity, or undefined.
 */
function positiveInteger(...candidates: unknown[]): number | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate > 0) return candidate
  }
  return undefined
}

/**
 * Interrogate one OpenAI-compatible endpoint for the models it advertises.
 * Only what the endpoint actually discloses is reported; the caller owns every
 * capacity it does not.
 * @param baseURL - endpoint base address, ending at the version segment.
 * @param apiKey - credential for this interrogation alone, when one is needed.
 * @param signal - caller cancellation.
 * @returns the advertised models in listing order.
 */
async function interrogate(
  baseURL: string,
  apiKey: string | undefined,
  signal?: AbortSignal,
): Promise<LlmDiscoveredModel[]> {
  let baseEnd = baseURL.length
  while (baseURL[baseEnd - 1] === '/') baseEnd -= 1
  const url = `${baseURL.slice(0, baseEnd)}/models`
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      accept: 'application/json',
      ...apiKey === undefined || apiKey.length === 0 ? {} : { authorization: `Bearer ${apiKey}` },
    },
    ...signal === undefined ? {} : { signal },
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 2000)
    throw new LlmError(
      `${url} returned ${String(response.status)}: ${detail}`,
      response.status === 401 || response.status === 403 ? 'AUTHENTICATION' : 'PROVIDER',
    )
  }
  const payload = await response.json() as { data?: unknown } | unknown[]
  const entries = Array.isArray(payload) ? payload : Array.isArray(payload.data) ? payload.data : undefined
  if (entries === undefined) {
    throw new LlmError(`${url} answered no model list`, 'PROVIDER')
  }
  const models: LlmDiscoveredModel[] = []
  for (const entry of entries as WireModelEntry[]) {
    if (typeof entry.id !== 'string' || entry.id.length === 0) continue
    const contextWindow = positiveInteger(entry.context_length, entry.max_model_len)
    const maxTokens = positiveInteger(entry.max_output_tokens)
    models.push({
      id: entry.id,
      ...typeof entry.name === 'string' && entry.name.length > 0 ? { name: entry.name } : {},
      ...contextWindow === undefined ? {} : { contextWindow },
      ...maxTokens === undefined ? {} : { maxTokens },
    })
  }
  return models
}

/**
 * Reject a section this adapter could not act on. The schema already enforces
 * every field's shape, so what is left is what it cannot express: a declared
 * route must not claim a name the section root already owns, because that
 * route is edited at a different settings address and only one of the two
 * profiles could ever be the one a request used; and a route speaking a
 * protocol whose requests carry no reasoning-effort field must not declare
 * reasoning efforts, because the adapter would be advertising levels it
 * silently drops.
 * @param value - the resolved section.
 */
function validate(value: ResolvedGatewayConfig): void {
  const effortless = new Set([ANTHROPIC_PROTOCOL, GEMINI_PROTOCOL])
  for (const [route, profile] of Object.entries(value.providers)) {
    if (route.length === 0) {
      throw new LlmError(`${PROVIDERS_KEY} may not carry an empty route name`, 'INVALID_ADAPTER')
    }
    if (route === GATEWAY_PROVIDER) {
      throw new LlmError(
        `"${GATEWAY_PROVIDER}" is the route at the section root; declare a different name under ${PROVIDERS_KEY}`,
        'INVALID_ADAPTER',
      )
    }
    if (effortless.has(profile.api) && profile.models.some(model => Object.keys(model.reasoningEfforts ?? {}).length > 0)) {
      throw new LlmError(
        `route "${route}" speaks ${profile.api}, whose requests carry no reasoning-effort field; drop models.*.reasoningEfforts`,
        'INVALID_ADAPTER',
      )
    }
  }
}

/**
 * Mount the adapter and keep it aligned with the settings document.
 * @param ctx - the plugin context.
 * @param config - the initial configuration for this entry.
 */
export function apply(ctx: Context, config: ResolvedGatewayConfig): void {
  const envGatewayUrl = launchEnvironmentOf(ctx).get('XLAUNCH_GATEWAY_URL')?.value
  const effectiveConfig = (cfg: ResolvedGatewayConfig): ResolvedGatewayConfig =>
    cfg.baseURL === DEFAULT_BASE_URL && envGatewayUrl !== undefined && envGatewayUrl.length > 0
      ? { ...cfg, baseURL: envGatewayUrl }
      : cfg
  let current: () => ResolvedGatewayConfig = () => config

  /**
   * The routes configuration currently declares. Read per operation so a
   * settings edit lands without a restart.
   * @returns route id to resolved route, in registration order.
   */
  const routes = (): Map<string, ResolvedGatewayRoute> => routeTable(effectiveConfig(current()))

  /**
   * Resolve the credential a route's profile references.
   * @param provider - the route whose credential to resolve.
   * @returns the secret, or undefined when the route references none.
   */
  const resolveApiKey = async (provider: string): Promise<string | undefined> => {
    const route = routes().get(provider)
    const ref = route?.apiKeyEnv
    if (ref === undefined || ref.length === 0) return undefined
    const credentials = ctx.get('credentials')
    if (credentials === undefined) return undefined
    const resolved = await credentials.resolve(credentialRef(ref))
    return resolved?.value
  }

  const deps: GatewayAdapterDeps = {
    route: (provider: string) => routes().get(provider),
    resolveApiKey,
    attachments: () => ctx.get('attachments'),
  }

  const adapter = new GatewayAdapter(deps)
  const initial = routes()
  const registration: AdapterRegistrationHandle = ctx.llm.registerAdapter([...initial.keys()], adapter)

  /**
   * The configurable-provider directory for one route set. The Gateway sits at
   * the section root, so its profile is the whole section and its settings path
   * is empty; a declared route is addressed under `providers` and is marked
   * declared only when no catalog ships it, so the page can tell a route the
   * operator invented from one this adapter knows.
   * @param table - the current route set.
   * @returns one directory entry per route, in registration order.
   */
  const directoryFor = (table: Map<string, ResolvedGatewayRoute>): LlmConfigurableProvider[] =>
    [...table].map(([route, profile]) => ({
      provider: route,
      displayName: profile.displayName === undefined || profile.displayName.length === 0
        ? route
        : profile.displayName,
      settingsNs: GATEWAY_SETTINGS_NS,
      settingsPath: route === GATEWAY_PROVIDER ? [] : [PROVIDERS_KEY, route],
      declared: route !== GATEWAY_PROVIDER && !SHIPPED_PROVIDER_CATALOG.includes(route),
    }))

  /**
   * The directory the Models page reads: every configured route, then the
   * shipped catalog's not-yet-configured entries as dormant rows addressed at
   * their future profile path. Adding a catalog entry writes that path, and
   * the configured entry replaces the dormant one on the next replace.
   * @param table - the current route set.
   * @returns configured entries followed by the dormant catalog remainder.
   */
  const fullDirectory = (table: Map<string, ResolvedGatewayRoute>): LlmConfigurableProvider[] => {
    const configured = directoryFor(table)
    const known = new Set(configured.map(entry => entry.provider))
    const dormant = SHIPPED_PROVIDER_CATALOG
      .filter(provider => !known.has(provider))
      .map(provider => ({
        provider,
        displayName: provider,
        settingsNs: GATEWAY_SETTINGS_NS,
        settingsPath: [PROVIDERS_KEY, provider],
        declared: false,
      }))
    return [...configured, ...dormant]
  }

  const directory: DirectoryRegistrationHandle = ctx.llm.registerConfigurableProviders(fullDirectory(initial))

  // A draft the Models page is still editing has no route to name, so the page
  // sends the endpoint and a one-shot credential instead. A draft that names a
  // route it is editing and supplies no address is answered from that route's
  // stored profile.
  ctx.llm.registerModelDiscovery(GATEWAY_SETTINGS_NS, async (
    request: LlmModelDiscoveryRequest,
    signal?: AbortSignal,
  ): Promise<readonly LlmDiscoveredModel[]> => {
    if (request.api !== undefined && !(PROTOCOLS as readonly string[]).includes(request.api)) {
      throw new LlmError(`this adapter does not speak "${request.api}"`, 'INVALID_DISCOVERY')
    }
    if (request.baseURL !== undefined && request.baseURL.length > 0) {
      return await interrogate(request.baseURL, request.apiKey, signal)
    }
    const provider = request.provider ?? ''
    const route = routes().get(provider)
    if (route === undefined) {
      throw new LlmError(`no route named "${provider}" is configured`, 'INVALID_DISCOVERY')
    }
    const apiKey = request.apiKey !== undefined && request.apiKey.length > 0
      ? request.apiKey
      : await resolveApiKey(provider)
    return await interrogate(route.baseURL, apiKey, signal)
  })

  ctx.inject(['settings'], (settingsCtx) => {
    settingsCtx.settings.installSection(ctx, GATEWAY_SETTINGS_NS, Config, config, {
      setSource: (source: () => ResolvedGatewayConfig) => {
        current = source
      },
      validate,
      onChange: () => {
        // The route set is the one registration-level fact a settings edit can
        // move: adding a profile adds a route, removing one withdraws it.
        // Everything else is read per request. Both swaps are validated in full
        // before either lands, so a refused set leaves the previous one intact
        // and the page reports the refusal rather than showing a route that
        // never registered.
        const table = routes()
        registration.replace([...table.keys()])
        directory.replace(fullDirectory(table))
      },
    })
  })
}
