/**
 * Usage settings section: token and time totals across every session the
 * host holds usage for.
 *
 * The host folds each session log into usage and timing totals and serves the
 * cached result on the session list, so sessions never opened in this client
 * are included. A session the host holds no usage for is different from one
 * that used nothing, so it is counted apart and never enters a total as zero.
 *
 * @module @xlaunch/client-ui-start/UsageSection
 */

import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import css from './UsageSection.module.css'

/** One measured session's totals. */
export interface UsageRow {
  readonly sessionId: string
  readonly title: string
  readonly uncachedInputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  /** Turn and wall-time totals; absent when the host served none for this session. */
  readonly stats?: {
    readonly turns: number
    readonly steps: number
    readonly llmMs: number
    readonly toolMs: number
    readonly ttftMs: number
    readonly ttftSteps: number
    readonly decodeMs: number
    readonly decodeTokens: number
  }
}

/** What the section reads: the measured rows, and how much of the list they cover. */
export interface UsageReading {
  readonly rows: readonly UsageRow[]
  /** Sessions in the list the host served no usage for. */
  readonly unmeasured: number
  /** Sessions in the list altogether. */
  readonly sessions: number
}

/** What the registration supplies to the section. */
export interface UsageSectionInjected {
  /** Open one session. */
  openSession: (sessionId: string) => void
  hooks: {
    /**
     * Usage read off the session list, bound by the renderer as useUsage. The
     * registration rebuilds it only when the list publishes a new snapshot.
     */
    usage: HostObservable<UsageReading>
  }
}

/** Props the renderer binds for the section. */
export type UsageSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
  & InjectFace<UsageSectionInjected>

/** Sum of the four token classes of one row. */
function totalOf(row: UsageRow): number {
  return row.uncachedInputTokens + row.outputTokens + row.cacheReadTokens + row.cacheWriteTokens
}

/**
 * Milliseconds as the largest two units that say something: `1h 4m`,
 * `3m 12s`, `8.4s`. Unit spellings come from the locale dictionary — the
 * `t` seat is passed in because this helper runs outside render.
 */
function duration(ms: number, t: (key: 'usage.duration.sec' | 'usage.duration.min' | 'usage.duration.hour', params?: Record<string, unknown>) => string): string {
  const seconds = ms / 1000
  if (seconds < 60) return t('usage.duration.sec', { s: seconds.toFixed(1) })
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t('usage.duration.min', { m: minutes, s: Math.floor(seconds % 60) })
  return t('usage.duration.hour', { h: Math.floor(minutes / 60), m: minutes % 60 })
}

/**
 * Render the Usage section.
 * @param props - locale copy, the usage observable, and the open action.
 * @returns the section element tree.
 */
export function UsageSection({ t, useUsage, openSession, close }: UsageSectionProps) {
  const reading = useUsage(value => value)
  const { rows, unmeasured, sessions } = reading
  const measured = rows.length
  const tokens = {
    uncachedInput: rows.reduce((sum, row) => sum + row.uncachedInputTokens, 0),
    output: rows.reduce((sum, row) => sum + row.outputTokens, 0),
    cacheRead: rows.reduce((sum, row) => sum + row.cacheReadTokens, 0),
    cacheWrite: rows.reduce((sum, row) => sum + row.cacheWriteTokens, 0),
  }
  const grand = tokens.uncachedInput + tokens.output + tokens.cacheRead + tokens.cacheWrite
  const timed = rows.flatMap(row => row.stats === undefined ? [] : [row.stats])
  const sum = (pick: (stats: NonNullable<UsageRow['stats']>) => number): number =>
    timed.reduce((total, stats) => total + pick(stats), 0)
  const ttftSteps = sum(stats => stats.ttftSteps)
  const decodeMs = sum(stats => stats.decodeMs)
  const ranked = [...rows].sort((a, b) => totalOf(b) - totalOf(a))
  const widest = ranked.length === 0 ? 0 : totalOf(ranked[0] as UsageRow)
  const number = (value: number): string => value.toLocaleString()

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('usage.title')}</h2>
      <p className={css['intro']}>{t('usage.intro')}</p>
      <p className={css['coverage']} role="status">
        {t('usage.coverage', { measured, sessions })}
        {unmeasured > 0 ? ` ${t('usage.unmeasured', { count: unmeasured })}` : ''}
      </p>

      {measured === 0 ? <p className={css['empty']}>{t('usage.none')}</p> : (
        <>
          <dl className={css['totals']}>
            <div className={css['total']}>
              <dt>{t('usage.tokens.all')}</dt>
              <dd>{number(grand)}</dd>
            </div>
            <div className={css['total']}>
              <dt>{t('usage.tokens.input')}</dt>
              <dd>{number(tokens.uncachedInput)}</dd>
            </div>
            <div className={css['total']}>
              <dt>{t('usage.tokens.output')}</dt>
              <dd>{number(tokens.output)}</dd>
            </div>
            <div className={css['total']}>
              <dt>{t('usage.tokens.cacheRead')}</dt>
              <dd>{number(tokens.cacheRead)}</dd>
            </div>
            <div className={css['total']}>
              <dt>{t('usage.tokens.cacheWrite')}</dt>
              <dd>{number(tokens.cacheWrite)}</dd>
            </div>
          </dl>

          {timed.length === 0 ? null : (
            <dl className={css['totals']}>
              <div className={css['total']}>
                <dt>{t('usage.turns')}</dt>
                <dd>{number(sum(stats => stats.turns))}</dd>
              </div>
              <div className={css['total']}>
                <dt>{t('usage.steps')}</dt>
                <dd>{number(sum(stats => stats.steps))}</dd>
              </div>
              <div className={css['total']}>
                <dt>{t('usage.modelTime')}</dt>
                <dd>{duration(sum(stats => stats.llmMs), t)}</dd>
              </div>
              <div className={css['total']}>
                <dt>{t('usage.toolTime')}</dt>
                <dd>{duration(sum(stats => stats.toolMs), t)}</dd>
              </div>
              {ttftSteps === 0 ? null : (
                <div className={css['total']}>
                  <dt>{t('usage.firstToken')}</dt>
                  <dd>{duration(sum(stats => stats.ttftMs) / ttftSteps, t)}</dd>
                </div>
              )}
              {decodeMs === 0 ? null : (
                <div className={css['total']}>
                  <dt>{t('usage.speed')}</dt>
                  <dd>{t('usage.speed.value', { rate: (sum(stats => stats.decodeTokens) / (decodeMs / 1000)).toFixed(1) })}</dd>
                </div>
              )}
            </dl>
          )}

          <h3 className={css['subheading']}>{t('usage.bySession')}</h3>
          <ul className={css['rows']}>
            {ranked.map((row) => {
              const total = totalOf(row)
              return (
                <li key={row.sessionId}>
                  <button
                    type="button"
                    className={css['row']}
                    onClick={() => {
                      openSession(row.sessionId)
                      close()
                    }}
                  >
                    <span className={css['rowHead']}>
                      <span className={css['rowTitle']}>{row.title}</span>
                      <span className={css['rowValue']}>{number(total)}</span>
                    </span>
                    <span className={css['track']} aria-hidden="true">
                      <span
                        className={css['bar']}
                        style={{ width: widest === 0 ? '0%' : `${(total / widest) * 100}%` }}
                      />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
