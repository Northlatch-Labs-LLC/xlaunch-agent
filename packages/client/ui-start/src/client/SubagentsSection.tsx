/**
 * Subagents settings section: which providers can start a child run in this
 * deployment, and every child run the session list knows, with the session
 * that started it.
 *
 * @module @xlaunch/client-ui-start/SubagentsSection
 */

import { Tag } from '@xlaunch/client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { SubagentProvidersValue } from '@xlaunch/api-capabilities-controller/types'
import type { RemoteReading } from './capability-state.ts'
import css from './SkillsSection.module.css'
import form from './McpServersSection.module.css'

/** One child run, read off the session list. */
export interface SubagentRunRow {
  readonly sessionId: string
  readonly title: string
  readonly parentSessionId: string
  /** The parent's title; undefined when the parent is no longer in the list. */
  readonly parentTitle: string | undefined
  readonly running: boolean
}

/** What the registration supplies to the section. */
export interface SubagentsSectionInjected {
  reload: () => void
  openSession: (sessionId: string) => void
  hooks: {
    /** The registered providers, bound as useSubagentProviders. */
    subagentProviders: HostObservable<RemoteReading<SubagentProvidersValue>>
    /** Child runs off the session list, bound as useSubagentRuns. */
    subagentRuns: HostObservable<readonly SubagentRunRow[]>
  }
}

/** Props the renderer binds for the section. */
export type SubagentsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
  & InjectFace<SubagentsSectionInjected>

/**
 * Render the Subagents section.
 * @param props - locale copy, the two observables, and the actions.
 * @returns the section element tree.
 */
export function SubagentsSection(props: SubagentsSectionProps) {
  const { t } = props
  const providers = props.useSubagentProviders(value => value)
  const runs = props.useSubagentRuns(value => value)
  const active = runs.filter(run => run.running).length

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('subagents.title')}</h2>
      <p className={css['intro']}>{t('subagents.intro')}</p>

      <h3 className={css['subheading']}>{t('subagents.providers')}</h3>
      <div className={css['bar']}>
        <button type="button" className={css['button']} onClick={props.reload}>{t('subagents.reload')}</button>
      </div>
      {providers.kind === 'loading' ? <p className={css['note']} role="status">{t('subagents.loading')}</p> : null}
      {providers.kind === 'failed'
        ? <p className={css['error']} role="alert">{t('subagents.failed', { message: providers.message })}</p>
        : null}
      {providers.kind === 'ready'
        ? providers.value.providers.length === 0
          ? <p className={css['error']}>{t('subagents.providers.none')}</p>
          : (
            <div className={css['skillHead']}>
              {providers.value.providers.map(name => <Tag key={name} tone="neutral">{name}</Tag>)}
            </div>
          )
        : null}

      <h3 className={css['subheading']}>{t('subagents.runs', { count: runs.length, active })}</h3>
      {runs.length === 0 ? <p className={css['note']}>{t('subagents.runs.none')}</p> : (
        <ul className={css['list']}>
          {runs.map(run => (
            <li key={run.sessionId} className={css['skill']}>
              <div className={css['skillHead']}>
                <span className={css['name']}>{run.title}</span>
                <Tag tone={run.running ? 'neutral' : 'quiet'}>
                  {run.running ? t('subagents.run.running') : t('subagents.run.idle')}
                </Tag>
                <span className={form['spacer']} />
                <button
                  type="button"
                  className={css['button']}
                  onClick={() => {
                    props.openSession(run.sessionId)
                    props.close()
                  }}
                >
                  {t('subagents.run.open')}
                </button>
              </div>
              <p className={css['description']}>
                {run.parentTitle === undefined
                  ? t('subagents.run.parentGone')
                  : t('subagents.run.parent', { title: run.parentTitle })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
