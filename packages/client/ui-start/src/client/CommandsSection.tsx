/**
 * Commands settings section: the user's own slash commands. Each is a prompt
 * template registered in the real command registry, so it completes and runs
 * from the composer like a built-in command.
 *
 * @module @xlaunch/client-ui-start/CommandsSection
 */

import { useState } from 'react'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { UserCommandValue, UserCommandsStatusValue } from '@xlaunch/api-capabilities-controller/types'
import type { RemoteReading, SettingFieldState } from './capability-state.ts'
import css from './SkillsSection.module.css'
import form from './McpServersSection.module.css'

/** One user command as the settings document stores it. */
export interface UserCommandEntry {
  name: string
  description: string
  prompt: string
}

/** The `user-commands` section as the Host serves it. */
export interface UserCommandsSettings {
  commands?: UserCommandEntry[]
}

/** What the registration supplies to the section. */
export interface CommandsSectionInjected {
  reload: () => void
  add: (entry: UserCommandEntry) => void
  remove: (name: string) => void
  hooks: {
    /** The configured commands and their registry state, bound as useUserCommands. */
    userCommands: HostObservable<RemoteReading<UserCommandsStatusValue>>
    /** The settings field's write state, bound as useUserCommandsField. */
    userCommandsField: HostObservable<SettingFieldState>
  }
}

/** Props the renderer binds for the section. */
export type CommandsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
  & InjectFace<CommandsSectionInjected>

/** The Host's command-name rule, mirrored so the form can say why a name is refused before it is sent. */
const COMMAND_NAME = /^[a-z][a-z0-9_-]{0,31}$/u

/**
 * Render the Commands section.
 * @param props - locale copy, the two observables, and the actions.
 * @returns the section element tree.
 */
export function CommandsSection(props: CommandsSectionProps) {
  const { t } = props
  const reading = props.useUserCommands(value => value)
  const field = props.useUserCommandsField(value => value)
  const canWrite = field.available && field.writable && !field.saving
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [prompt, setPrompt] = useState('')
  const [problem, setProblem] = useState<string>()

  const submit = (): void => {
    const trimmedName = name.trim().replace(/^\//, '')
    if (!COMMAND_NAME.test(trimmedName)) {
      setProblem(t('commands.problem.name'))
      return
    }
    if (description.trim() === '') {
      setProblem(t('commands.problem.description'))
      return
    }
    if (prompt.trim() === '') {
      setProblem(t('commands.problem.prompt'))
      return
    }
    props.add({ name: trimmedName, description: description.trim(), prompt })
    setProblem(undefined)
    setName('')
    setDescription('')
    setPrompt('')
  }

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('commands.title')}</h2>
      <p className={css['intro']}>{t('commands.intro')}</p>

      {!field.available ? <p className={css['note']}>{t('commands.absent')}</p> : (
        <>
          <div className={css['bar']}>
            <button type="button" className={css['button']} onClick={props.reload}>{t('commands.reload')}</button>
          </div>
          {reading.kind === 'loading' ? <p className={css['note']} role="status">{t('commands.loading')}</p> : null}
          {reading.kind === 'failed'
            ? <p className={css['error']} role="alert">{t('commands.failed', { message: reading.message })}</p>
            : null}
          {reading.kind === 'ready'
            ? reading.value.commands.length === 0
              ? <p className={css['note']}>{t('commands.none')}</p>
              : (
                <ul className={css['list']}>
                  {reading.value.commands.map(command => (
                    <CommandRow
                      key={command.name}
                      command={command}
                      t={t}
                      disabled={!canWrite}
                      onRemove={() => { props.remove(command.name) }}
                    />
                  ))}
                </ul>
              )
            : null}

          <h3 className={css['subheading']}>{t('commands.add')}</h3>
          {!field.writable ? <p className={css['note']} role="status">{t('commands.readOnly')}</p> : null}
          <form
            className={form['form']}
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <label className={form['field']}>
              <span className={css['label']}>{t('commands.field.name')}</span>
              <input
                className={css['input']}
                type="text"
                value={name}
                disabled={!canWrite}
                onChange={(event) => { setName(event.target.value) }}
              />
              <span className={css['note']}>{t('commands.field.name.hint')}</span>
            </label>
            <label className={form['field']}>
              <span className={css['label']}>{t('commands.field.description')}</span>
              <input
                className={css['input']}
                type="text"
                value={description}
                disabled={!canWrite}
                onChange={(event) => { setDescription(event.target.value) }}
              />
            </label>
            <label className={form['field']}>
              <span className={css['label']}>{t('commands.field.prompt')}</span>
              <textarea
                className={form['area']}
                rows={6}
                value={prompt}
                disabled={!canWrite}
                onChange={(event) => { setPrompt(event.target.value) }}
              />
              <span className={css['note']}>{t('commands.field.prompt.hint')}</span>
            </label>
            {problem === undefined ? null : <p className={css['error']} role="alert">{problem}</p>}
            {field.rejected ? <p className={css['error']} role="alert">{t('commands.rejected')}</p> : null}
            <div className={css['bar']}>
              <button type="submit" className={css['button']} disabled={!canWrite}>{t('commands.add.submit')}</button>
            </div>
          </form>
        </>
      )}
    </div>
  )
}

/** One configured command: how it is typed, what it sends, and whether the registry holds it. */
function CommandRow({ command, t, disabled, onRemove }: {
  command: UserCommandValue
  t: CommandsSectionProps['t']
  disabled: boolean
  onRemove: () => void
}) {
  return (
    <li className={css['skill']}>
      <div className={css['skillHead']}>
        <span className={css['name']}>{`/${command.name}`}</span>
        <Tag tone={command.registered ? 'neutral' : 'quiet'}>
          {command.registered ? t('commands.state.registered') : t('commands.state.refused')}
        </Tag>
        <span className={form['spacer']} />
        <button type="button" className={css['button']} disabled={disabled} onClick={onRemove}>
          {t('commands.remove')}
        </button>
      </div>
      <p className={css['description']}>{command.description}</p>
      <pre className={form['prompt']}>{command.prompt}</pre>
      {command.error === undefined ? null : <p className={css['error']}>{command.error}</p>}
    </li>
  )
}
