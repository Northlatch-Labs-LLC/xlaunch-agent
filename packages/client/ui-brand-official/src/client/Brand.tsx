import type { SidebarBrandMarkOwnerProps } from '@xlaunch/client-ui-sidebar/client'
import { XlaunchLockup, XlaunchMark } from './artwork.tsx'

/**
 * Render the official Xlaunch mark at the size its host surface requests.
 * @param props - Host-supplied mark presentation.
 * @returns the official mark (aria-hidden; the name slot carries the identity).
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <XlaunchMark size={size} />
}

/**
 * Render the official name lockup: "XLAUNCH" with "AGENT" in its pill.
 *
 * Xlaunch is the apex brand and carries the weight; Agent names this one
 * product within it and sits subordinate in the pill, so a sibling product
 * reuses the same wordmark with its own word.
 *
 * @returns the brand lockup (decorative; the product name carries the
 * accessible identity).
 */
export function OfficialBrandName() {
  return <XlaunchLockup height={16} />
}
