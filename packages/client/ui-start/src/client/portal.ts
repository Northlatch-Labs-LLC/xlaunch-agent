/**
 * Where a customer buys credits.
 *
 * Purchasing happens in the Xlaunch customer portal, never inside the harness:
 * the harness holds no payment surface and takes no card. The portal is one
 * address for the product, independent of which Gateway a deployment routes
 * through, so it is named here rather than derived from the model route.
 *
 * @module @xlaunch/client-ui-start/portal
 */

/** The Xlaunch customer portal. */
export const XLAUNCH_PORTAL_URL = 'https://portal.weir.social'
