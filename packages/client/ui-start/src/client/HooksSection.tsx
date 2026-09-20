/**
 * Hooks settings section: shell commands the harness runs at points in the
 * agent's lifecycle, in the same event-and-matcher shape as a Claude Code
 * `hooks.json`, so an existing hook moves over unchanged.
 *
 * @module @xlaunch/client-ui-start/HooksSection
 */

import { useState } from 'react'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { HookGroupValue, HooksStatusValue } from '@xlaunch/api-capabilities-controller/types'
import type { RemoteReading, SettingFieldState } from './capability-state.ts'
import css from './SkillsSection.module.css'
import form from './McpServersSection.module.css'

/** One matcher group as the settings document stores it. */
export interface HookGroupEntry {
  matcher?: string
  hooks: Array<{ type: string; command: string; timeout?: number }>
}

/** The `hooks` section as the Host serves it. */
export interface HooksSettings {
  hooks?: Record<string, HookGroupEntry[]>
}

/** A hook the form asks to add. */
export interface NewHook {
  event: string
  matcher: string | undefined
  command: string
  timeoutSec: number | undefined
}

/** What the registration supplies to the section. */
export interface HooksSectionInjected {
  reload: () => void
  add: (hook: NewHook) => void
  /** Remove one matcher group, addressed by its event and position. */
  remove: (event: string, index: number) => void
  hooks: {
    /** The hook configuration and bridge state, bound as useHooksStatus. */
    hooksStatus: HostObservable<RemoteReading<HooksStatusValue>>
    /** The settings field's write state, bound as useHooksField. */
    hooksField: HostObservable<SettingFieldState>
  }
}

/** Props the renderer binds for the section. */
export type HooksSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
  & InjectFace<HooksSectionInjected>

/**
 * Render the Hooks section.
 * @param props - locale copy, the two observables, and the actions.
 * @returns the section element tree.
 */
export function HooksSection(props: HooksSectionProps) {
  const { t } = props
  const reading = props.useHooksStatus(value => value)
  const field = props.useHooksField(value => value)
  const canWrite = field.available && field.writable && !field.saving

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('hooks.title')}</h2>
      <p className={css['intro']}>{t('hooks.intro')}</p>

      {!field.available ? <p className={css['note']}>{t('hooks.absent')}</p> : (
        <>
          <div className={css['bar']}>
            <button type="button" className={css['button']} onClick={props.reload}>{t('hooks.reload')}</button>
          </div>
          {reading.kind === 'loading' ? <p className={css['note']} role="status">{t('hooks.loading')}</p> : null}
          {reading.kind === 'failed'
            ? <p className={css['error']} role="alert">{t('hooks.failed', { message: reading.message })}</p>
            : null}
          {reading.kind === 'ready'
            ? (
              <>
                {reading.value.bridge.state === 'failed'
                  ? <p className={css['error']} role="alert">{reading.value.bridge.error}</p>
                  : null}
                {reading.value.groups.length === 0
                  ? <p className={css['note']}>{t('hooks.none')}</p>
                  : (
                    <ul className={css['list']}>
                      {reading.value.groups.map(group => (
                        <GroupRow
                          key={`${group.event}:${group.index}`}
                          group={group}
                          t={t}
                          disabled={!canWrite}
                          onRemove={() => { props.remove(group.event, group.index) }}
                        />
                      ))}
                    </ul>
                  )}
                <h3 className={css['subheading']}>{t('hooks.add')}</h3>
                {!field.writable ? <p className={css['note']} role="status">{t('hooks.readOnly')}</p> : null}
                <AddHook t={t} status={reading.value} disabled={!canWrite} onAdd={props.add} />
                {field.rejected ? <p className={css['error']} role="alert">{t('hooks.rejected')}</p> : null}
              </>
            )
            : null}
        </>
      )}
    </div>
  )
}

/** One matcher group: when it fires, what it matches, and what it runs. */
function GroupRow({ group, t, disabled, onRemove }: {
  group: HookGroupValue
  t: HooksSectionProps['t']
  disabled: boolean
  onRemove: () => void
}) {
  return (
    <li className={css['skill']}>
      <div className={css['skillHead']}>
        <span className={css['name']}>{group.event}</span>
        <Tag tone="neutral">{group.matcher === undefined ? t('hooks.matcher.any') : group.matcher}</Tag>
        <span className={form['spacer']} />
        <button type="button" className={css['button']} disabled={disabled} onClick={onRemove}>
          {t('hooks.remove')}
        </button>
      </div>
      {group.hooks.map((hook, index) => (
        <div key={`${index}:${hook.command}`}>
          <pre className={form['prompt']}>{hook.command}</pre>
          {hook.timeoutSec === undefined ? null : <p className={css['note']}>{t('hooks.timeout', { seconds: hook.timeoutSec })}</p>}
          {hook.runs ? null : <p className={css['error']}>{t('hooks.unsupported')}</p>}
        </div>
      ))}
    </li>
  )
}

/** The add-hook form. The event list and which events take a matcher both come from the Host. */
function AddHook({ t, status, disabled, onAdd }: {
  t: HooksSectionProps['t']
  status: HooksStatusValue
  disabled: boolean
  onAdd: (hook: NewHook) => void
}) {
  const [event, setEvent] = useState(status.events[0] ?? '')
  const [matcher, setMatcher] = useState('')
  const [command, setCommand] = useState('')
  const [timeout, setTimeoutText] = useState('')
  const [problem, setProblem] = useState<string>()
  const takesMatcher = !status.matcherlessEvents.includes(event)

  const submit = (): void => {
    if (command.trim() === '') {
      setProblem(t('hooks.problem.command'))
      return
    }
    if (takesMatcher && matcher.trim() !== '') {
      try {
        new RegExp(matcher.trim())
      } catch {
        setProblem(t('hooks.problem.matcher'))
        return
      }
    }
    const seconds = timeout.trim() === '' ? undefined : Number(timeout.trim())
    if (seconds !== undefined && (!Number.isFinite(seconds) || seconds < 1)) {
      setProblem(t('hooks.problem.timeout'))
      return
    }
    onAdd({
      event,
      matcher: takesMatcher && matcher.trim() !== '' ? matcher.trim() : undefined,
      command: command.trim(),
      timeoutSec: seconds,
    })
    setProblem(undefined)
    setMatcher('')
    setCommand('')
    setTimeoutText('')
  }

  return (
    <form
      className={form['form']}
      onSubmit={(submitEvent) => {
        submitEvent.preventDefault()
        submit()
      }}
    >
      <label className={form['field']}>
        <span className={css['label']}>{t('hooks.field.event')}</span>
        <select
          className={css['select']}
          value={event}
          disabled={disabled}
          onChange={(change) => { setEvent(change.target.value) }}
        >
          {status.events.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      {takesMatcher
        ? (
          <label className={form['field']}>
            <span className={css['label']}>{t('hooks.field.matcher')}</span>
            <input
              className={css['input']}
              type="text"
              value={matcher}
              disabled={disabled}
              onChange={(change) => { setMatcher(change.target.value) }}
            />
            <span className={css['note']}>{t('hooks.field.matcher.hint')}</span>
          </label>
        )
        : null}
      <label className={form['field']}>
        <span className={css['label']}>{t('hooks.field.command')}</span>
        <textarea
          className={form['area']}
          rows={3}
          value={command}
          disabled={disabled}
          spellCheck={false}
          onChange={(change) => { setCommand(change.target.value) }}
        />
        <span className={css['note']}>{t('hooks.field.command.hint')}</span>
      </label>
      <label className={form['field']}>
        <span className={css['label']}>{t('hooks.field.timeout')}</span>
        <input
          className={css['input']}
          type="text"
          inputMode="numeric"
          value={timeout}
          disabled={disabled}
          onChange={(change) => { setTimeoutText(change.target.value) }}
        />
      </label>
      {problem === undefined ? null : <p className={css['error']} role="alert">{problem}</p>}
      <div className={css['bar']}>
        <button type="submit" className={css['button']} disabled={disabled}>{t('hooks.add.submit')}</button>
      </div>
    </form>
  )
}
