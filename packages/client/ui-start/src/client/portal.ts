/**
 * Where a customer tops up their Gateway balance.
 *
 * The harness already knows the Gateway it routes through; the customer portal
 * lives at that same deployment, so the address is derived rather than
 * configured twice and cannot drift from the route actually in use.
 *
 * @module @xlaunch/client-ui-start/portal
 */

/** The `llm-gateway` settings section, narrowed to the field this needs. */
export interface GatewaySection {
  /** Gateway base address, ending at the version segment. */
  readonly baseURL?: unknown
}

/** Settings namespace owned by the Gateway adapter. */
export const GATEWAY_SETTINGS_NAMESPACE = 'llm-gateway'

/**
 * The customer portal for a Gateway base address.
 *
 * A base URL ends at its version segment (`/v1`); the portal is served from the
 * same origin, so the version segment is dropped and nothing else is assumed
 * about the deployment's path layout.
 *
 * @param baseURL - the configured Gateway base address.
 * @returns the portal address, or undefined when the setting is absent or not
 * a URL — a caller shows nothing rather than opening a guess.
 */
export function portalUrlOf(baseURL: unknown): string | undefined {
  if (typeof baseURL !== 'string' || baseURL.trim() === '') return undefined
  try {
    // Scheme case is not normalized by callers: `Https://…` appears in real
    // settings documents and `new URL` accepts it, so parsing decides.
    const url = new URL(baseURL.trim())
    return url.origin
  } catch {
    return undefined
  }
}
