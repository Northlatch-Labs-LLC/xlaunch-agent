/**
 * Skills settings section: every skill the host can see for a chosen project,
 * where each one comes from, and the extra folders the user has added.
 *
 * @module @xlaunch/client-ui-start/SkillsSection
 */

import { useState } from 'react'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { HostObservable } from '@xlaunch/client-ui-slots'
import type { CatalogSkill, SkillsSettingsState } from './skills-settings-controller.ts'
import type { StartPointsKey } from './locales.ts'
import css from './SkillsSection.module.css'

/** What the registration supplies to the section. */
export interface SkillsSectionInjected {
  selectProject: (path: string | undefined) => void
  reload: () => void
  addFolder: (dir: string) => void
  removeFolder: (dir: string) => void
  hooks: {
    /** Section state, bound by the renderer as useSkillsSettings. */
    skillsSettings: HostObservable<SkillsSettingsState>
  }
}

/** Props the renderer binds for the section. */
export type SkillsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
  & InjectFace<SkillsSectionInjected>

/** Sources this package has copy for; any other source shows its own identifier. */
const SOURCE_KEYS: Readonly<Record<string, StartPointsKey>> = {
  'project-xlaunch': 'skills.source.project',
  'project-agents': 'skills.source.project',
  'custom': 'skills.source.custom',
  'user-xlaunch': 'skills.source.user',
  'user-agents': 'skills.source.user',
  'bundled': 'skills.source.bundled',
  'runtime': 'skills.source.runtime',
}

/**
 * Render the Skills section.
 * @param props - locale copy, the section state, and its actions.
 * @returns the section element tree.
 */
export function SkillsSection(props: SkillsSectionProps) {
  const { t } = props
  const state = props.useSkillsSettings(value => value)
  const [draft, setDraft] = useState('')
  const { catalog, folders } = state
  const canWrite = folders.available && folders.writable && !folders.saving

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('skills.title')}</h2>
      <p className={css['intro']}>{t('skills.intro')}</p>

      <div className={css['bar']}>
        <label className={css['label']} htmlFor="skills-settings-project">{t('skills.project')}</label>
        <select
          id="skills-settings-project"
          className={css['select']}
          value={state.project ?? ''}
          onChange={(event) => { props.selectProject(event.target.value === '' ? undefined : event.target.value) }}
        >
          <option value="">{t('skills.project.none')}</option>
          {state.projects.map(project => (
            <option key={project.path} value={project.path}>{project.title}</option>
          ))}
        </select>
        <button type="button" className={css['button']} onClick={props.reload}>{t('skills.reload')}</button>
      </div>

      {catalog.kind === 'loading' ? <p className={css['note']} role="status">{t('skills.loading')}</p> : null}
      {catalog.kind === 'failed'
        ? <p className={css['error']} role="alert">{t('skills.failed', { message: catalog.message })}</p>
        : null}
      {catalog.kind === 'ready'
        ? (
          <>
            {catalog.complete ? null : <p className={css['error']} role="status">{t('skills.partial')}</p>}
            {catalog.skills.length === 0
              ? <p className={css['note']}>{t('skills.empty')}</p>
              : (
                <ul className={css['list']}>
                  {catalog.skills.map(skill => <SkillRow key={skill.name} skill={skill} t={t} />)}
                </ul>
              )}
          </>
        )
        : null}

      <h3 className={css['subheading']}>{t('skills.folders')}</h3>
      <p className={css['intro']}>{t('skills.folders.intro')}</p>
      {!folders.available ? <p className={css['note']}>{t('skills.folders.absent')}</p> : (
        <>
          {folders.dirs.length === 0 ? <p className={css['note']}>{t('skills.folders.none')}</p> : (
            <ul className={css['list']}>
              {folders.dirs.map(dir => (
                <li key={dir} className={css['folder']}>
                  <code className={css['path']}>{dir}</code>
                  <button
                    type="button"
                    className={css['button']}
                    disabled={!canWrite}
                    onClick={() => { props.removeFolder(dir) }}
                  >
                    {t('skills.folders.remove')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className={css['bar']}
            onSubmit={(event) => {
              event.preventDefault()
              props.addFolder(draft)
              setDraft('')
            }}
          >
            <input
              className={css['input']}
              type="text"
              aria-label={t('skills.folders.add')}
              placeholder={t('skills.folders.placeholder')}
              value={draft}
              disabled={!canWrite}
              onChange={(event) => { setDraft(event.target.value) }}
            />
            <button type="submit" className={css['button']} disabled={!canWrite || draft.trim() === ''}>
              {t('skills.folders.add')}
            </button>
          </form>
          {!folders.writable ? <p className={css['note']} role="status">{t('skills.folders.readOnly')}</p> : null}
          {folders.rejected === undefined ? null : (
            <p className={css['error']} role="alert">{t('skills.folders.rejected', { dir: folders.rejected })}</p>
          )}
        </>
      )}
    </div>
  )
}

/** One catalog row: the name a person types, what it does, who may invoke it, where it lives. */
function SkillRow({ skill, t }: { skill: CatalogSkill; t: SkillsSectionProps['t'] }) {
  const sourceKey = SOURCE_KEYS[skill.source]
  return (
    <li className={css['skill']}>
      <div className={css['skillHead']}>
        <span className={css['name']}>{`/${skill.name}`}</span>
        <Tag tone="neutral">{sourceKey === undefined ? skill.source : t(sourceKey)}</Tag>
        {skill.userInvocable ? <Tag tone="quiet">{t('skills.invoke.user')}</Tag> : null}
        {skill.modelInvocable ? <Tag tone="quiet">{t('skills.invoke.model')}</Tag> : null}
      </div>
      <p className={css['description']}>{skill.description}</p>
      {skill.directory === undefined ? null : <code className={css['path']}>{skill.directory}</code>}
    </li>
  )
}
