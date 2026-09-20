/**
 * The credits row at the sidebar foot.
 *
 * Adding funds happens in the Xlaunch customer portal: the harness takes no
 * payment and holds no card details. The portal's address belongs to the
 * deployment and is served by the Host as the `portal` settings section. While
 * none is served the row is not rendered, rather than offering a dead link or
 * somebody else's portal.
 *
 * @module @xlaunch/client-ui-start/CreditsAction
 */

import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import { Icon } from './icons.tsx'
import css from './SidebarSections.module.css'

/** What the registration supplies to this row. */
export interface CreditsActionInjected {
  hooks: {
    /** The customer portal address, bound as usePortalUrl; undefined while the Host serves none. */
    portalUrl: HostObservable<string | undefined>
  }
}

/** Props composed for this slot entry. */
export type CreditsActionProps =
  PropsRuntime<'sidebar.footer.action'>
  & InjectFace<CreditsActionInjected>
  & PropsLocale<'start.points'>

/**
 * Render the credits row.
 * @param props - the sidebar's column state, the portal address observable, and the locale seat.
 * @returns the row, or nothing while no portal address is served.
 */
export function CreditsAction({ wide, usePortalUrl, t }: CreditsActionProps) {
  const portalUrl = usePortalUrl(value => value)
  const label = t('footer.credits')
  if (portalUrl === undefined) return null
  return (
    <a
      className={wide ? css['row'] : `${css['row']} ${css['rail']}`}
      href={portalUrl}
      target="_blank"
      rel="noreferrer noopener"
      title={label}
    >
      <span className={css['icon']} aria-hidden="true">
        <Icon name="credits" />
      </span>
      {wide ? <span className={css['label']}>{label}</span> : null}
    </a>
  )
}
