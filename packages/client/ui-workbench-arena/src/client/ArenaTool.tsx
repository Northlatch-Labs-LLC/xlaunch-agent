/**
 * The Arena tool: staged subagent competition on a brief, in the operator's
 * workbench.
 *
 * Persona cards show each competitor's latest submission per round; the
 * operator watches the pipeline (angles → cross-critique → final), removes a
 * competitor at any time, and judges the winner — the judged record (winning
 * plan plus every refused angle) is offered for the operator to persist.
 *
 * @module @xlaunch/client-ui-workbench-arena/ArenaTool
 */

import { useCallback, useEffect, useState } from 'react'
import type { ArenaMatch } from '@xlaunch/arena/src/index.ts'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
// Type-only: the 'workbench.tool' slot contract this component's runtime
// share derives from (PropsRuntime<'workbench.tool'>).
import type {} from '@xlaunch/client-ui-workbench/client'
import css from './ArenaTool.module.css'

/** What the registration supplies to the tool. */
export interface ArenaToolInjected {
  /** Start a match on a brief, parented by the current session's agent. */
  start: (brief: string, parentAgentId: string) => Promise<void>
  /** The watching snapshot. */
  state: () => Promise<{ active: boolean; pending: readonly string[]; match: ArenaMatch }>
  /** Remove one competitor. */
  eliminate: (competitor: string) => Promise<void>
  /** Judge the winner; resolves with the durable record markdown. */
  judge: (winner: string) => Promise<string>
}

/** Props composed for this workbench tool. */
export type ArenaToolProps =
  PropsRuntime<'workbench.tool'>
  & InjectFace<ArenaToolInjected>
  & PropsLocale<'workbench.arena'>

/** One watch refresh cadence while a match is live. */
const POLL_MS = 1_500

/**
 * Render the Arena tool.
 * @param props - the arena actions, the locale seat, and the runtime share.
 * @returns the tool.
 */
export function ArenaTool(props: ArenaToolProps) {
  const { visible, start, state, eliminate, judge, t } = props
  const sessionId = 'sessionId' in props ? (props as { sessionId?: unknown }).sessionId : undefined
  const [brief, setBrief] = useState('')
  const [snapshot, setSnapshot] = useState<{ active: boolean; pending: readonly string[]; match: ArenaMatch } | undefined>(undefined)
  const [record, setRecord] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const refresh = useCallback(() => {
    void state().then(setSnapshot, () => { /* transient transport failure; next poll retries */ })
  }, [state])

  // The panel reports whether this tool is showing: a hidden tool pauses
  // its watch poll (the workbench contract for live tools).
  useEffect(() => {
    if (!visible) return
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    return () => { window.clearInterval(timer) }
  }, [refresh, visible])

  const active = snapshot?.active === true
  const match = snapshot?.match

  // The match parents its children on the current session's agent: no open
  // session means no parent, and the start control stays off until one is.
  const parentAgentId = sessionId === undefined ? undefined : String(sessionId)

  const onStart = (): void => {
    if (brief.trim() === '' || parentAgentId === undefined) return
    setError(undefined)
    setRecord(undefined)
    start(brief.trim(), parentAgentId).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  const onJudge = (winner: string): void => {
    void judge(winner).then((markdown) => {
      setRecord(markdown)
      refresh()
    }, (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  if (!active) {
    return (
      <section className={css.root}>
        <p className={css.intro}>{t('intro')}</p>
        {record !== undefined && (
          <textarea
            className={css.record}
            readOnly
            value={record}
            aria-label={t('record.copied')}
            onFocus={() => { void navigator.clipboard?.writeText(record) }}
          />
        )}
        <label className={css.briefLabel} htmlFor="arena-brief">{t('brief.label')}</label>
        <textarea
          id="arena-brief"
          className={css.briefInput}
          placeholder={t('brief.placeholder')}
          value={brief}
          onChange={(event) => { setBrief(event.target.value) }}
        />
        <button type="button" className={css.start} onClick={onStart} disabled={brief.trim() === '' || parentAgentId === undefined}>
          {t('start')}
        </button>
        {parentAgentId === undefined && <p className={css.intro}>{t('state.no-session')}</p>}
        {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      </section>
    )
  }

  const phase = match?.phase ?? 'angles'
  const pending = new Set(snapshot?.pending ?? [])
  const atFinal = phase === 'final'
  const running = phase !== 'done' && pending.size > 0

  return (
    <section className={css.root}>
      <header className={css.header}>
        <span className={css.phase}>
          {t(`phase.${phase}`)}
        </span>
        <span className={css.state}>
          {phase === 'done' ? t('phase.done') : running ? t('state.running') : atFinal ? t('state.waiting') : t('state.idle')}
        </span>
      </header>
      <div className={css.cards}>
        {(match?.roster ?? []).map((competitor) => {
          const eliminated = match?.eliminated[competitor.id] !== undefined
          const isPending = pending.has(competitor.id)
          const lastSubmission = latestSubmission(match, competitor.id)
          return (
            <article key={competitor.id} className={css.card} data-eliminated={eliminated || undefined}>
              <header className={css.cardHeader}>
                <h3 className={css.cardTitle}>{competitor.label}</h3>
                {isPending && !eliminated && <span className={css.pending}>{t('pending')}</span>}
                {eliminated && <span className={css.eliminatedTag}>{t('eliminated')}</span>}
                {!eliminated && phase !== 'done' && (
                  <button
                    type="button"
                    className={css.eliminate}
                    onClick={() => { void eliminate(competitor.id).then(refresh, () => { /* next poll recovers */ }) }}
                  >
                    {t('eliminate')}
                  </button>
                )}
              </header>
              {lastSubmission !== undefined && (
                <p className={css.submission}>{clip(lastSubmission, 600)}</p>
              )}
              {atFinal && !eliminated && (
                <button type="button" className={css.judge} onClick={() => { onJudge(competitor.id) }}>
                  {t('judge')}
                </button>
              )}
            </article>
          )
        })}
      </div>
      {parentAgentId === undefined && <p className={css.intro}>{t('state.no-session')}</p>}
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
    </section>
  )
}

/** The competitor's most recent submission across rounds. */
function latestSubmission(match: ArenaMatch | undefined, competitor: string): string | undefined {
  const rounds = match?.rounds ?? []
  for (let index = rounds.length - 1; index >= 0; index -= 1) {
    const round = rounds[index]
    const found = round?.submissions.find(submission => submission.competitor === competitor)
    if (found !== undefined) return found.text
  }
  return undefined
}

/** Clip long submission text for the card view; the record keeps everything. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`
}
