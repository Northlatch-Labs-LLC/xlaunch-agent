/**
 * Computer Use settings section: whether the agent may see and drive this
 * computer, whether it must ask first, and what the operating system has
 * consented to. A switch here is a real switch: turning it on registers the
 * `computer` tool on the Host, turning it off withdraws it.
 *
 * @module @xlaunch/client-ui-start/ComputerUseSection
 */

import { useEffect, useState } from 'react'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { ComputerUseStatusValue } from '@xlaunch/api-capabilities-controller/types'
import type { RemoteReading, SettingFieldState } from './capability-state.ts'
import css from './SkillsSection.module.css'
import form from './McpServersSection.module.css'

/** The `computer-use` section as the Host serves it. */
export interface ComputerUseSettings {
  enabled?: boolean
  confirmActions?: boolean
  maxImageWidth?: number
}

/** What the registration supplies to the section. */
export interface ComputerUseSectionInjected {
  reload: () => void
  setEnabled: (enabled: boolean) => void
  setConfirmActions: (confirm: boolean) => void
  setMaxImageWidth: (width: number) => void
  hooks: {
    /** The engine's status, bound as useComputerUseStatus. */
    computerUseStatus: HostObservable<RemoteReading<ComputerUseStatusValue>>
    /** The resolved settings section, bound as useComputerUseSettings; undefined until the Host serves it. */
    computerUseSettings: HostObservable<ComputerUseSettings | undefined>
    /** Write state of the section, bound as useComputerUseField. */
    computerUseField: HostObservable<SettingFieldState>
  }
}

/** Props the renderer binds for the section. */
export type ComputerUseSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
  & InjectFace<ComputerUseSectionInjected>

/**
 * Render the Computer Use section.
 * @param props - locale copy, the three observables, and the write actions.
 * @returns the section element tree.
 */
export function ComputerUseSection(props: ComputerUseSectionProps) {
  const { t } = props
  const reading = props.useComputerUseStatus(value => value)
  const settings = props.useComputerUseSettings(value => value)
  const field = props.useComputerUseField(value => value)
  const canWrite = field.available && field.writable && !field.saving
  const [width, setWidth] = useState('')
  // The draft follows the Host value until the person types; a save or an
  // outside change re-seeds it.
  useEffect(() => {
    setWidth(settings?.maxImageWidth === undefined ? '' : String(settings.maxImageWidth))
  }, [settings?.maxImageWidth])
  const parsedWidth = Number(width.trim())
  // The form only checks that the draft is a whole number; the accepted range
  // is the Host schema's to enforce, and a refusal shows below.
  const widthValid = width.trim() !== '' && Number.isInteger(parsedWidth) && parsedWidth > 0
  const widthDirty = settings?.maxImageWidth !== undefined && parsedWidth !== settings.maxImageWidth

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('computer.title')}</h2>
      <p className={css['intro']}>{t('computer.intro')}</p>

      {!field.available || settings === undefined ? <p className={css['note']}>{t('computer.absent')}</p> : (
        <>
          {!field.writable ? <p className={css['note']} role="status">{t('computer.readOnly')}</p> : null}
          <label className={form['toggle']}>
            <input
              type="checkbox"
              role="switch"
              checked={settings.enabled === true}
              disabled={!canWrite}
              onChange={(event) => { props.setEnabled(event.target.checked) }}
            />
            <span>
              <span className={css['name']}>{t('computer.enabled')}</span>
              <span className={css['note']}>{t('computer.enabled.hint')}</span>
            </span>
          </label>
          <label className={form['toggle']}>
            <input
              type="checkbox"
              role="switch"
              checked={settings.confirmActions !== false}
              disabled={!canWrite}
              onChange={(event) => { props.setConfirmActions(event.target.checked) }}
            />
            <span>
              <span className={css['name']}>{t('computer.confirm')}</span>
              <span className={css['note']}>{t('computer.confirm.hint')}</span>
            </span>
          </label>
          <form
            className={form['field']}
            onSubmit={(event) => {
              event.preventDefault()
              if (widthValid && widthDirty) props.setMaxImageWidth(parsedWidth)
            }}
          >
            <label className={css['label']} htmlFor="computer-use-width">{t('computer.width')}</label>
            <div className={css['bar']}>
              <input
                id="computer-use-width"
                className={css['input']}
                type="text"
                inputMode="numeric"
                value={width}
                disabled={!canWrite}
                onChange={(event) => { setWidth(event.target.value) }}
              />
              <button type="submit" className={css['button']} disabled={!canWrite || !widthValid || !widthDirty}>
                {t('computer.width.save')}
              </button>
            </div>
            <span className={widthValid || width.trim() === '' ? css['note'] : css['error']}>{t('computer.width.hint')}</span>
          </form>
          {field.rejected ? <p className={css['error']} role="alert">{t('computer.rejected')}</p> : null}
        </>
      )}

      <h3 className={css['subheading']}>{t('computer.status')}</h3>
      <div className={css['bar']}>
        <button type="button" className={css['button']} onClick={props.reload}>{t('computer.reload')}</button>
      </div>
      {reading.kind === 'loading' ? <p className={css['note']} role="status">{t('computer.loading')}</p> : null}
      {reading.kind === 'failed'
        ? <p className={css['error']} role="alert">{t('computer.failed', { message: reading.message })}</p>
        : null}
      {reading.kind === 'ready' ? <Status status={reading.value} t={t} /> : null}
    </div>
  )
}

/** What the engine and the operating system report, with nothing filled in. */
function Status({ status, t }: { status: ComputerUseStatusValue; t: ComputerUseSectionProps['t'] }) {
  if (!status.supported) {
    return <p className={css['error']}>{t('computer.unsupported', { platform: status.platform })}</p>
  }
  const { consent } = status
  return (
    <ul className={css['list']}>
      <li className={css['skill']}>
        <div className={css['skillHead']}>
          <span className={css['name']}>{t('computer.tool')}</span>
          <Tag tone={status.toolRegistered ? 'neutral' : 'quiet'}>
            {status.toolRegistered ? t('computer.tool.on') : t('computer.tool.off')}
          </Tag>
        </div>
      </li>
      {consent === undefined ? null : !consent.ok
        ? (
          <li className={css['skill']}>
            <p className={css['error']}>{t('computer.consent.unknown', { message: consent.error })}</p>
          </li>
        )
        : (
          <>
            <li className={css['skill']}>
              <div className={css['skillHead']}>
                <span className={css['name']}>{t('computer.screen')}</span>
                <Tag tone={consent.screenRecording ? 'neutral' : 'quiet'}>
                  {consent.screenRecording ? t('computer.granted') : t('computer.denied')}
                </Tag>
              </div>
              {consent.screenRecording ? null : <p className={css['description']}>{t('computer.screen.how')}</p>}
            </li>
            <li className={css['skill']}>
              <div className={css['skillHead']}>
                <span className={css['name']}>{t('computer.input')}</span>
                <Tag tone={consent.accessibility ? 'neutral' : 'quiet'}>
                  {consent.accessibility ? t('computer.granted') : t('computer.denied')}
                </Tag>
              </div>
              {consent.accessibility ? null : <p className={css['description']}>{t('computer.input.how')}</p>}
            </li>
          </>
        )}
    </ul>
  )
}
