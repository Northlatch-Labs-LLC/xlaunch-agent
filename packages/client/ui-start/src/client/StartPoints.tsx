/**
 * Starting points on the blank Hero.
 *
 * Every capability the harness carries is reachable only once a Session is
 * open, which left the landing screen empty of everything the product can do.
 * Each card here opens a Session in the current Workspace with its request
 * waiting in the composer, unsent, so the user sees the words before the agent
 * acts on them.
 *
 * @module @xlaunch/client-ui-start/StartPoints
 */

import type { PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import { CAPABILITIES } from './capabilities.ts'
import { Icon } from './icons.tsx'
import css from './StartPoints.module.css'

/** Props composed for this slot entry. */
export type StartPointsProps =
  PropsRuntime<'conversation.hero.start'> & PropsLocale<'start.points'>

/**
 * Render the starting-point grid.
 * @param props - the owner's start action and this plugin's locale seat.
 * @returns the grid element.
 */
export function StartPoints({ start, t }: StartPointsProps) {
  const ready = start !== undefined
  return (
    <div className={css['root']}>
      <span className={css['heading']}>{t('heading')}</span>
      <p className={css['hint']}>{ready ? t('hint') : t('blocked')}</p>
      <div className={css['grid']}>
        {CAPABILITIES.map(capability => (
          <button
            key={capability.id}
            type="button"
            className={css['card']}
            disabled={!ready}
            onClick={() => { start?.(capability.request) }}
          >
            <span className={css['icon']} aria-hidden="true">
              <Icon name={capability.id} size={15} />
            </span>
            <span className={css['label']}>{t(`card.${capability.id}` as 'card.ship')}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
