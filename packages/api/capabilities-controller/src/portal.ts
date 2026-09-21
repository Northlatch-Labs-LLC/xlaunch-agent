/**
 * Host owner of the `portal` settings section: the address of the Xlaunch
 * customer portal, where an account is managed and credits are bought.
 *
 * The harness takes no payment; it only links there. Which address that is
 * belongs to the deployment, so it is configuration, in three layers: the
 * composition names its own product's portal, `XLAUNCH_PORTAL_URL` overrides
 * that for a deployment that runs its own, and a person can override it again
 * in the settings document. With none of the three set there is no address,
 * and the harness offers no link rather than a wrong one.
 *
 * @module @xlaunch/api-capabilities-controller/portal
 */

import { Context, Service } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
// Type-only: the optional ctx.settings merge. Without it no address is served.
import type {} from '@xlaunch/settings'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the customer portal address. */
    portalSettings: PortalSettingsService
  }
}

/** Settings namespace holding the customer portal address. */
export const PORTAL_SETTINGS_NAMESPACE = 'portal'

/** Environment variable supplying the deployment's portal address. */
export const PORTAL_URL_ENV = 'XLAUNCH_PORTAL_URL'

/** The `portal` settings section. */
export interface PortalSettings {
  /** Absolute http(s) address of the customer portal; empty when the deployment has none. */
  readonly url: string
}

/** Schema of the `portal` settings section. */
export const PortalSettingsSchema: z<PortalSettings> = z.object({
  url: z.string().default(''),
})

/**
 * Reject an address a browser could not open as a link.
 * @param settings - the resolved section, schema-valid by construction.
 * @throws {TypeError} when the address is set and is not an absolute http(s) URL.
 */
export function assertServiceablePortal(settings: PortalSettings): void {
  if (settings.url === '') return
  let parsed: URL
  try {
    parsed = new URL(settings.url)
  } catch {
    throw new TypeError(`portal.url "${settings.url}" is not an absolute URL`)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new TypeError(`portal.url "${settings.url}" must be an http or https address`)
  }
}

/** What the composition may name as its product's portal. */
export interface PortalConfig {
  /** The composed product's portal address; `XLAUNCH_PORTAL_URL` overrides it. */
  url?: string
}

/** Installs the `portal` settings section over the deployment's own address. */
export class PortalSettingsService extends Service {
  static Config: z<PortalConfig> = z.object({
    url: z.string().default(''),
  })

  /**
   * @param ctx - Host context.
   * @param config - the composition's own portal address, if it has one.
   */
  constructor(ctx: Context, config: PortalConfig = {}) {
    super(ctx, 'portalSettings')
    // The environment wins: a deployment running its own portal says so there,
    // and an explicitly empty value turns the link off without editing the
    // composition.
    const fromEnv = process.env[PORTAL_URL_ENV]
    const entry: PortalSettings = { url: (fromEnv ?? config.url ?? '').trim() }
    assertServiceablePortal(entry)
    ctx.inject(['settings'], (settingsCtx) => {
      settingsCtx.settings.installSection(ctx, PORTAL_SETTINGS_NAMESPACE, PortalSettingsSchema, entry, {
        validate: assertServiceablePortal,
        // The section is read by clients only; nothing on the Host derives from it.
        setSource: () => {},
        onChange: () => {},
      })
    })
  }
}

export default PortalSettingsService
