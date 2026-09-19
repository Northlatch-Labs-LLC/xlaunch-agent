/**
 * The Gateway credits row at the sidebar foot.
 *
 * Adding funds happens in the Gateway's own customer portal — the harness does
 * not take payment and holds no card details. This row opens that portal for
 * the Gateway the harness is actually routing through, and hides itself when no
 * Gateway address is configured rather than offering a dead link.
 *
 * @module @xlaunch/client-ui-start/CreditsAction
 */

import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import css from './SidebarSections.module.css'

/** What the registration supplies to this row. */
export interface CreditsActionInjected {
  /** The customer portal address, or undefined when no Gateway is configured. */
  portalUrl: string | undefined
}

/** Props composed for this slot entry. */
export type CreditsActionProps =
  PropsRuntime<'sidebar.footer.action'>
  & InjectFace<CreditsActionInjected>
  & PropsLocale<'start.points'>

/**
 * Render the credits row.
 * @param props - the sidebar's column state, the portal address, and the locale seat.
 * @returns the row, or nothing when no Gateway is configured.
 */
export function CreditsAction({ wide, portalUrl, t }: CreditsActionProps) {
  if (portalUrl === undefined) return null
  const label = t('footer.credits')
  return (
    <a
      className={wide ? css['row'] : `${css['row']} ${css['rail']}`}
      href={portalUrl}
      target="_blank"
      rel="noreferrer noopener"
      title={label}
    >
      <span className={css['icon']} aria-hidden="true">
        <i className="ri-wallet-3-line"></i>
      </span>
      {wide ? <span className={css['label']}>{label}</span> : null}
    </a>
  )
}
