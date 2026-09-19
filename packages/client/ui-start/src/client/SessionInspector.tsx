/**
 * The Session inspector: one View tab holding everything true of the
 * conversation you are in.
 *
 * These facts are per-Session by nature — a task list, a token count, a
 * reminder, the skill catalog a preset composed. Presented in a global rail
 * they are empty whenever no Session is selected, which teaches the reader the
 * product is hollow. As a View tab beside Chat and Trajectory they sit inside
 * the Session's own scope, so the standard kit hands them a `sessionId` and a
 * projection reader and every section always has its subject.
 *
 * @module @xlaunch/client-ui-start/SessionInspector
 */

import { useEffect, useState } from 'react'
// Type-only: these packages DECLARE the `schedule` and `tokenUsage` keys of
// SessionProjectionMap through module augmentation.
import type {} from '@xlaunch/schedule/client'
import type {} from '@xlaunch/token-meter/client'
import type {} from '@xlaunch/session-stats/types'
import type { SessionListState } from '@xlaunch/api-session-controller/client'
import type { SessionId } from '@xlaunch/session/types'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { SkillsState } from './SkillsPanel.tsx'
import { SkillsBody } from './SkillsPanel.tsx'
import css from './SessionInspector.module.css'

/** What the registration supplies to the inspector. */
export interface SessionInspectorInjected {
  /** Read this Session's skill catalog. */
  readSkills: (sessionId: SessionId) => Promise<SkillsState>
}

/** Props composed for this View entry. */
export type SessionInspectorProps =
  PropsRuntime<'conversation.view'>
  & InjectFace<SessionInspectorInjected>
  & PropsLocale<'start.points'>

type SessionJob = SessionListState['jobsBySession'][SessionId][number]

const NO_JOBS: readonly SessionJob[] = []

/** Format an integer with the viewer's own grouping. */
function count(value: number): string {
  return new Intl.NumberFormat().format(value)
}

/** Format a durable UTC target in the viewer's own locale and zone. */
function when(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    .format(Date.parse(iso))
}

/**
 * Render the Session inspector.
 * @param props - the Session standard kit, the skill reader, and the locale seat.
 * @returns the inspector body.
 */
export function SessionInspector({
  sessionId, useProjection, useSessions, readSkills, t,
}: SessionInspectorProps) {
  const todos = useProjection('todos')
  const schedules = useProjection('schedule')
  const usage = useProjection('tokenUsage')
  const stats = useProjection('sessionStats')
  const preset = useProjection('agentPreset')
  const jobs = useSessions(state => state.jobsBySession[sessionId] ?? NO_JOBS)

  const [skills, setSkills] = useState<SkillsState>({ kind: 'idle' })
  useEffect(() => {
    let live = true
    setSkills({ kind: 'loading' })
    readSkills(sessionId).then(
      (next) => { if (live) setSkills(next) },
      // A rejected read is still an answer the section must state; it never
      // leaves the panel sitting on 'loading'.
      (error: unknown) => { if (live) setSkills({ kind: 'failed', message: String(error) }) },
    )
    return () => { live = false }
  }, [sessionId, readSkills])

  const total = usage === undefined
    ? 0
    : usage.uncachedInputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens

  return (
    <div className={css['root']}>
      <Section title={t('inspect.tasks')} count={todos?.length}>
        {todos === null || todos === undefined || todos.length === 0
          ? <Empty>{t('panel.tasks.empty')}</Empty>
          : (
            <ul className={css['list']}>
              {todos.map((todo, index) => (
                <li key={`${index}-${todo.content}`} className={css['todo']} data-status={todo.status}>
                  <span className={css['dot']} aria-hidden="true" />
                  <span className={todo.status === 'completed' ? css['done'] : undefined}>
                    {todo.content}
                  </span>
                </li>
              ))}
            </ul>
          )}
      </Section>

      <Section
        title={t('inspect.automations')}
        count={(schedules?.length ?? 0) + jobs.length}
      >
        {(schedules === undefined || schedules.length === 0) && jobs.length === 0
          ? <Empty>{t('panel.automations.empty')}</Empty>
          : (
            <>
              {schedules?.map(record => (
                <div key={record.id} className={css['card']}>
                  <div className={css['cardHead']}>
                    <Tag>
                      {record.kind === 'every'
                        ? t('panel.automations.every', { seconds: record.everySeconds })
                        : t('panel.automations.once')}
                    </Tag>
                    <time className={css['meta']} dateTime={record.scheduledAt}>
                      {when(record.scheduledAt)}
                    </time>
                  </div>
                  <p className={css['cardBody']}>{record.prompt}</p>
                </div>
              ))}
              {jobs.map(job => (
                <div key={job.id} className={css['card']}>
                  <div className={css['cardHead']}>
                    <Tag>{job.status}</Tag>
                    <span className={css['meta']}>{job.kind}</span>
                  </div>
                  <p className={css['cardBody']}>{job.label}</p>
                </div>
              ))}
            </>
          )}
      </Section>

      <Section title={t('inspect.usage')}>
        {usage === undefined
          ? <Empty>{t('panel.usage.empty')}</Empty>
          : (
            <dl className={css['stats']}>
              <Stat label={t('panel.usage.input')} value={count(usage.uncachedInputTokens)} />
              <Stat label={t('panel.usage.output')} value={count(usage.outputTokens)} />
              <Stat label={t('panel.usage.cacheRead')} value={count(usage.cacheReadTokens)} />
              <Stat label={t('panel.usage.cacheWrite')} value={count(usage.cacheWriteTokens)} />
              <Stat label={t('panel.usage.total')} value={count(total)} total />
              {stats === undefined || stats === null
                ? null
                : (
                  <>
                    <Stat label={t('inspect.turns')} value={count(stats.turns)} />
                    <Stat label={t('inspect.steps')} value={count(stats.steps)} />
                  </>
                )}
            </dl>
          )}
      </Section>

      <Section title={t('inspect.skills')}>
        <SkillsBody state={skills} t={t} />
      </Section>

      {preset === undefined || preset === null
        ? null
        : (
          <Section title={t('inspect.preset')}>
            <code className={css['preset']}>{preset}</code>
          </Section>
        )}
    </div>
  )
}

/** One titled block of the inspector. */
function Section({ title, count: n, children }: {
  title: string
  count?: number | undefined
  children: React.ReactNode
}) {
  return (
    <section className={css['section']}>
      <h2 className={css['sectionTitle']}>
        {title}
        {n === undefined || n === 0 ? null : <span className={css['badge']}>{n}</span>}
      </h2>
      {children}
    </section>
  )
}

/** The reason a section has nothing, never a blank box. */
function Empty({ children }: { children: React.ReactNode }) {
  return <p className={css['empty']}>{children}</p>
}

/** One label/value row of the usage table. */
function Stat({ label, value, total }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={total === true ? `${css['stat']} ${css['statTotal']}` : css['stat']}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
