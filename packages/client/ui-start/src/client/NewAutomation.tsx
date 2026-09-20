/**
 * The "new automation" form of the Automations panel.
 *
 * A schedule lives inside a Session and is created by the agent's own schedule
 * tool, so the form does not write a schedule itself. It turns what to run and
 * when into one precise request and opens a task with that request waiting in
 * the composer. The person reads it, sends it, and the agent schedules it with
 * the same tool and the same limits as any other schedule; the run then shows
 * in this panel.
 *
 * @module @xlaunch/client-ui-start/NewAutomation
 */

import { useState } from 'react'
import { MIN_EVERY_INTERVAL_SECONDS } from '@xlaunch/schedule/client'
import type { StartPointsKey } from './locales.ts'
import css from './RailPanels.module.css'
import form from './McpServersSection.module.css'

type T = (key: StartPointsKey, params?: Record<string, string | number>) => string

/** How the run is timed. */
type Timing = 'every' | 'after' | 'at'

/** Units the form offers, with their length in seconds. */
const UNITS = [
  { id: 'minutes', seconds: 60 },
  { id: 'hours', seconds: 3_600 },
  { id: 'days', seconds: 86_400 },
] as const

type UnitId = typeof UNITS[number]['id']

/**
 * Render the form.
 * @param props - the locale seat and the action that opens a task with a request.
 * @returns the form.
 */
export function NewAutomation({ t, onRequest }: {
  t: T
  /** Open a task with the request; a rejection keeps the form as it is and says so. */
  onRequest: (request: string) => Promise<void>
}) {
  const [prompt, setPrompt] = useState('')
  const [timing, setTiming] = useState<Timing>('every')
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<UnitId>('hours')
  const [at, setAt] = useState('')
  const [problem, setProblem] = useState<string>()
  const [sending, setSending] = useState(false)

  /** Hand the request over; only a task that really opened clears the form. */
  const send = (request: string): void => {
    setSending(true)
    setProblem(undefined)
    onRequest(request).then(
      () => {
        setPrompt('')
        setAmount('')
        setAt('')
      },
      (error: unknown) => { setProblem(t('automation.problem.start', { message: String(error) })) },
    ).finally(() => { setSending(false) })
  }

  const submit = (): void => {
    const task = prompt.trim()
    if (task === '') {
      setProblem(t('automation.problem.prompt'))
      return
    }
    if (timing === 'at') {
      const when = new Date(at)
      if (at === '' || Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
        setProblem(t('automation.problem.at'))
        return
      }
      // An absolute instant with its offset: the agent must not have to guess a time zone.
      send(t('automation.request.at', { when: when.toISOString(), task }))
    } else {
      const count = Number(amount.trim())
      const seconds = count * (UNITS.find(entry => entry.id === unit)?.seconds ?? 0)
      if (amount.trim() === '' || !Number.isInteger(count) || count < 1) {
        setProblem(t('automation.problem.amount'))
        return
      }
      if (timing === 'every' && seconds < MIN_EVERY_INTERVAL_SECONDS) {
        setProblem(t('automation.problem.tooOften', { minutes: MIN_EVERY_INTERVAL_SECONDS / 60 }))
        return
      }
      send(t(timing === 'every' ? 'automation.request.every' : 'automation.request.after', { seconds, task }))
    }
  }

  return (
    <form
      className={form['form']}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <p className={css['note']}>{t('automation.how')}</p>
      <label className={form['field']}>
        <span>{t('automation.field.prompt')}</span>
        <textarea
          className={form['area']}
          rows={3}
          value={prompt}
          onChange={(event) => { setPrompt(event.target.value) }}
        />
      </label>
      <label className={form['field']}>
        <span>{t('automation.field.timing')}</span>
        <select
          className={form['area']}
          value={timing}
          onChange={(event) => { setTiming(event.target.value as Timing) }}
        >
          <option value="every">{t('automation.timing.every')}</option>
          <option value="after">{t('automation.timing.after')}</option>
          <option value="at">{t('automation.timing.at')}</option>
        </select>
      </label>
      {timing === 'at'
        ? (
          <label className={form['field']}>
            <span>{t('automation.field.at')}</span>
            <input
              className={form['area']}
              type="datetime-local"
              value={at}
              onChange={(event) => { setAt(event.target.value) }}
            />
          </label>
        )
        : (
          <div className={form['pair']}>
            <label className={form['field']}>
              <span>{timing === 'every' ? t('automation.field.every') : t('automation.field.after')}</span>
              <input
                className={form['area']}
                type="text"
                inputMode="numeric"
                value={amount}
                onChange={(event) => { setAmount(event.target.value) }}
              />
            </label>
            <label className={form['field']}>
              <span>{t('automation.field.unit')}</span>
              <select
                className={form['area']}
                value={unit}
                onChange={(event) => { setUnit(event.target.value as UnitId) }}
              >
                {UNITS.map(entry => <option key={entry.id} value={entry.id}>{t(`automation.unit.${entry.id}`)}</option>)}
              </select>
            </label>
          </div>
        )}
      {problem === undefined ? null : <p className={form['problem']} role="alert">{problem}</p>}
      <div>
        <button type="submit" className={form['submit']} disabled={sending}>{t('automation.submit')}</button>
      </div>
    </form>
  )
}
