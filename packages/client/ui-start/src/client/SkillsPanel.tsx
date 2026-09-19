/**
 * The Skills panel body.
 *
 * The catalog is the live one: `skills/list` answers for a Session's own
 * composition, so what this lists is what that Session's agent can actually
 * invoke — repository skills and the user's own skill roots together. A
 * Session is therefore required, and its absence is stated rather than filled
 * with a deployment-wide guess.
 *
 * @module @xlaunch/client-ui-start/SkillsPanel
 */

import type { SkillEntry } from '@xlaunch/api-remotes/client'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { TranslateNS } from '@xlaunch/client-ui-slots'
import css from './RailPanels.module.css'

/** What the panel knows about the catalog read. */
export type SkillsState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly skills: readonly SkillEntry[] }

/**
 * Render the Skills panel body.
 * @param props - the catalog state and the locale seat.
 * @returns the catalog, or the reason there is none.
 */
export function SkillsBody({ state, t }: {
  state: SkillsState
  t: TranslateNS<'start.points'>
}) {
  if (state.kind === 'idle' || state.kind === 'loading') {
    return <p className={css['note']}>{t('panel.skills.loading')}</p>
  }
  if (state.kind === 'failed') {
    return (
      <p className={css['error']}>
        {t('panel.skills.failed')}
        {' '}
        <span className={css['reason']}>{state.message}</span>
      </p>
    )
  }
  if (state.skills.length === 0) {
    return <p className={css['note']}>{t('panel.skills.empty')}</p>
  }
  return (
    <>
      <p className={css['count']}>{t('panel.skills.count', { n: state.skills.length })}</p>
      <ul className={css['list']}>
        {state.skills.map(skill => (
          <li key={skill.name} className={css['item']}>
            <div className={css['head']}>
              <code className={css['name']}>
                /
                {skill.name}
              </code>
              {skill.modelInvocable ? <Tag>{t('panel.skills.modelInvocable')}</Tag> : null}
            </div>
            <p className={css['body']}>{skill.description}</p>
            {skill.whenToUse === undefined
              ? null
              : <p className={css['when']}>{skill.whenToUse}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}
