/**
 * The Arena tool: staged subagent competition on a brief, in the operator's
 * workbench.
 *
 * Persona cards show each competitor's latest submission per round plus an
 * honest stats line; the operator watches the pipeline (angles →
 * cross-critique → final), picks the roster subset on the start form, removes
 * a competitor at any time, stops the whole match, and judges the winner —
 * the judged record (winning plan plus every refused angle) is copied through
 * an explicit control, never by focus. Failures — spawn failure, fold
 * refusal, operator stop — surface in a role=alert banner; a match never
 * dies silently.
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
  start: (brief: string, parentAgentId: string, personas?: readonly string[]) => Promise<void>
  /** The watching snapshot; `failure` names how a match ended without a judge. */
  state: () => Promise<{
    active: boolean
    pending: readonly string[]
    match: ArenaMatch | null
    failure?: string
  }>
  /** Remove one competitor (disposes its in-flight run). */
  eliminate: (competitor: string) => Promise<void>
  /** Judge the winner; resolves with the durable record markdown. */
  judge: (winner: string) => Promise<string>
  /** Stop the running match: dispose every child and clear. */
  stop: () => Promise<void>
}

/** Props composed for this workbench tool. */
export type ArenaToolProps =
  PropsRuntime<'workbench.tool'>
  & InjectFace<ArenaToolInjected>
  & PropsLocale<'workbench.arena'>

/** One watch refresh cadence while a match is live. */
const POLL_MS = 1_500

/** The fixed roster, in display order, for the start-form chips. */
const ROSTER: readonly { id: string; key: 'contrarian' | 'minimalist' | 'maximalist' | 'risk-first' | 'budget' }[] = [
  { id: 'contrarian', key: 'contrarian' },
  { id: 'minimalist', key: 'minimalist' },
  { id: 'maximalist', key: 'maximalist' },
  { id: 'risk-first', key: 'risk-first' },
  { id: 'budget', key: 'budget' },
]

/**
 * Render the Arena tool.
 * @param props - the arena actions, the locale seat, and the runtime share.
 * @returns the tool.
 */
export function ArenaTool(props: ArenaToolProps) {
  const { visible, start, state, eliminate, judge, stop, t } = props
  const sessionId = 'sessionId' in props ? (props as { sessionId?: unknown }).sessionId : undefined
  const [brief, setBrief] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(ROSTER.map(entry => entry.id)))
  const [snapshot, setSnapshot] = useState<{
    active: boolean
    pending: readonly string[]
    match: ArenaMatch | undefined
    failure?: string
  } | undefined>(undefined)
  const [record, setRecord] = useState<string | undefined>(undefined)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const refresh = useCallback(() => {
    void state().then(
      (next) => { setSnapshot({ ...next, match: next.match ?? undefined }) },
      () => { /* transient transport failure; next poll retries */ },
    )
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
  const match = snapshot?.match ?? undefined
  const failure = snapshot?.failure

  // The match parents its children on the current session's agent: no open
  // session means no parent, and the start control stays off until one is.
  const parentAgentId = typeof sessionId === 'string' ? sessionId : undefined

  const onStart = (): void => {
    if (brief.trim() === '' || parentAgentId === undefined) return
    setError(undefined)
    setRecord(undefined)
    setCopied(false)
    const personas = selected.size === ROSTER.length ? undefined : [...selected]
    start(brief.trim(), parentAgentId, personas).catch((cause: unknown) => {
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

  const onCopy = (): void => {
    if (record === undefined) return
    void navigator.clipboard.writeText(record).then(() => { setCopied(true) }, () => { setCopied(false) })
  }

  const onChip = (id: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        if (next.size === 1) return next // a match needs at least one competitor
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  if (!active) {
    return (
      <section className={css.root}>
        <p className={css.intro}>{t('intro')}</p>
        {failure !== undefined && (
          <p className={css.error} role="alert">{t('failure.title')} {failure}</p>
        )}
        {record !== undefined && (
          <div className={css.recordBlock}>
            <span className={css.recordLabel}>{t('record.label')}</span>
            <textarea
              className={css.record}
              readOnly
              value={record}
              aria-label={t('record.label')}
            />
            <button type="button" className={css.recordCopy} onClick={onCopy}>
              {copied ? t('record.copied') : t('record.copy')}
            </button>
          </div>
        )}
        <label className={css.briefLabel} htmlFor="arena-brief">{t('brief.label')}</label>
        <textarea
          id="arena-brief"
          className={css.briefInput}
          placeholder={t('brief.placeholder')}
          value={brief}
          onChange={(event) => { setBrief(event.target.value) }}
        />
        <fieldset className={css.chips}>
          <legend className={css.chipsLabel}>{t('personas.label')}</legend>
          {ROSTER.map(entry => (
            <button
              key={entry.id}
              type="button"
              className={css.chip}
              data-selected={selected.has(entry.id) || undefined}
              aria-pressed={selected.has(entry.id)}
              onClick={() => { onChip(entry.id) }}
            >
              {t(`persona.${entry.key}`)}
            </button>
          ))}
        </fieldset>
        <button
          type="button"
          className={css.start}
          onClick={onStart}
          disabled={brief.trim() === '' || parentAgentId === undefined}
        >
          {t('start')}
        </button>
        {parentAgentId === undefined && <p className={css.intro}>{t('state.no-session')}</p>}
        {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      </section>
    )
  }

  const phase = match === undefined ? 'angles' : match.phase
  // snapshot stays undefined until the first poll resolves; the optional
  // chain is runtime-load-bearing even though the state generic confuses the
  // type-aware pass into seeing a non-nullish value.
  // oxlint-disable-next-line no-unnecessary-condition -- first-poll window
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
        <button
          type="button"
          className={css.stop}
          onClick={() => { void stop().then(refresh, () => { /* next poll recovers */ }) }}
        >
          {t('stop')}
        </button>
      </header>
      <div className={css.cards}>
        {(match?.roster ?? []).map((competitor) => {
          const eliminated = match?.eliminated[competitor.id] !== undefined
          const isPending = pending.has(competitor.id)
          const lastSubmission = latestSubmission(match, competitor.id)
          const stats = competitorStats(match, competitor.id)
          const judgeLocked = !atFinal && !eliminated && phase !== 'done'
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
              {stats !== undefined && (
                <p className={css.stats}>{t('stats.line', { rounds: String(stats.rounds), chars: String(stats.chars) })}</p>
              )}
              {judgeLocked && <p className={css.judgeLocked}>{t('state.judge-locked')}</p>}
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
function latestSubmission(match: ArenaMatch | null | undefined, competitor: string): string | undefined {
  const rounds = match?.rounds ?? []
  for (const round of rounds) {
    const found = round.submissions.find(submission => submission.competitor === competitor)
    if (found !== undefined) return found.text
  }
  return undefined
}

/** The competitor's accumulated rounds and chars, derived client-side from the snapshot. */
function competitorStats(match: ArenaMatch | null | undefined, competitor: string): { rounds: number; chars: number } | undefined {
  const rounds = match?.rounds ?? []
  if (rounds.length === 0) return undefined
  let count = 0
  let chars = 0
  for (const round of rounds) {
    const found = round.submissions.find(submission => submission.competitor === competitor)
    if (found === undefined) continue
    count += 1
    chars += found.text.length
  }
  return { rounds: count, chars }
}

/** Clip long submission text for the card view; the record keeps everything. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`
}
