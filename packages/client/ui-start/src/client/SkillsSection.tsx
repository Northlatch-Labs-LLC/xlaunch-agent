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
  setDisabled: (name: string, off: boolean) => void
  setScanAgentsHome: (on: boolean) => void
  removeSkill: (name: string) => void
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

/** Sources whose files are the person's own, so a skill from them can be deleted here. */
const REMOVABLE_SOURCES = new Set(['user-xlaunch', 'user-agents', 'custom'])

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

/** The catalog view filters: a text query plus the on/off state chip. */
type StatusFilter = 'all' | 'active' | 'disabled'

/**
 * Apply the section's filters: case-insensitive text match over name and
 * description, then the status chip. Pure so the scale path (hundreds of
 * skills) stays testable without a host.
 * @param skills - the full catalog.
 * @param query - trimmed search text; empty matches everything.
 * @param status - which disabled state to show.
 * @returns the skills to render, catalog order preserved.
 */
export function filterSkills(
  skills: readonly CatalogSkill[],
  query: string,
  status: StatusFilter,
): readonly CatalogSkill[] {
  const needle = query.trim().toLowerCase()
  return skills.filter((skill) => {
    if (status === 'active' && skill.disabled) return false
    if (status === 'disabled' && !skill.disabled) return false
    if (needle === '') return true
    return skill.name.toLowerCase().includes(needle)
      || skill.description.toLowerCase().includes(needle)
  })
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
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const { catalog, folders, removal } = state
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
                <>
                  <div className={css['bar']}>
                    <input
                      className={css['input']}
                      type="search"
                      aria-label={t('skills.search')}
                      placeholder={t('skills.search')}
                      value={query}
                      onChange={(event) => { setQuery(event.target.value) }}
                    />
                    <span role="group" aria-label={t('skills.title')} className={css['actions']}>
                      {(['all', 'active', 'disabled'] as const).map(option => (
                        <button
                          key={option}
                          type="button"
                          className={css['button']}
                          aria-pressed={status === option}
                          onClick={() => { setStatus(option) }}
                        >
                          {t(`skills.filter.${option}`)}
                        </button>
                      ))}
                    </span>
                  </div>
                  {(() => {
                    const shown = filterSkills(catalog.skills, query, status)
                    if (shown.length === 0) {
                      return <p className={css['note']}>{t('skills.search.empty', { query: query.trim() })}</p>
                    }
                    return (
                      <>
                        <p className={css['note']}>{t('skills.count', { shown: shown.length, total: catalog.skills.length })}</p>
                        <ul className={css['list']}>
                          {shown.map(skill => (
                            <SkillRow
                              key={skill.name}
                              skill={skill}
                              t={t}
                              canWrite={canWrite}
                              removing={removal.pending === skill.name}
                              onToggle={() => { props.setDisabled(skill.name, !skill.disabled) }}
                              onRemove={() => { props.removeSkill(skill.name) }}
                            />
                          ))}
                        </ul>
                      </>
                    )
                  })()}
                </>
              )}
          </>
        )
        : null}

      {removal.failed === undefined ? null : <p className={css['error']} role="alert">{t('skills.remove.failed', { message: removal.failed })}</p>}

      <label className={css['switchRow']}>
        <input
          id="skills-scan-agents-home"
          type="checkbox"
          checked={folders.scanAgentsHome}
          disabled={!canWrite}
          onChange={(event) => { props.setScanAgentsHome(event.target.checked) }}
        />
        <span>
          <span className={css['name']}>{t('skills.agentsHome')}</span>
          <span className={css['note']}>{t('skills.agentsHome.hint')}</span>
        </span>
      </label>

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

/**
 * One catalog row: the name a person types, what it does, who may invoke it,
 * where it lives, and the two things they can do to it: turn it off for
 * everyone, or delete it when it is theirs.
 */
function SkillRow({ skill, t, canWrite, removing, onToggle, onRemove }: {
  skill: CatalogSkill
  t: SkillsSectionProps['t']
  canWrite: boolean
  removing: boolean
  onToggle: () => void
  onRemove: () => void
}) {
  const sourceKey = SOURCE_KEYS[skill.source]
  const [confirming, setConfirming] = useState(false)
  const removable = REMOVABLE_SOURCES.has(skill.source) && skill.directory !== undefined
  return (
    <li className={css['skill']} data-disabled={skill.disabled || undefined}>
      <div className={css['skillHead']}>
        <span className={css['name']}>{`/${skill.name}`}</span>
        <Tag tone="neutral">{sourceKey === undefined ? skill.source : t(sourceKey)}</Tag>
        {skill.disabled ? <Tag tone="quiet">{t('skills.hidden')}</Tag> : null}
        {!skill.disabled && skill.userInvocable ? <Tag tone="quiet">{t('skills.invoke.user')}</Tag> : null}
        {!skill.disabled && skill.modelInvocable ? <Tag tone="quiet">{t('skills.invoke.model')}</Tag> : null}
        <span className={css['actions']}>
          <button
            type="button"
            className={css['toggle']}
            aria-pressed={!skill.disabled}
            disabled={!canWrite}
            onClick={onToggle}
          >
            {skill.disabled ? t('skills.off') : t('skills.on')}
          </button>
          {removable && !confirming ? (
            <button type="button" className={css['button']} disabled={removing} onClick={() => { setConfirming(true) }}>
              {t('skills.remove')}
            </button>
          ) : null}
          {removable && confirming ? (
            <span className={css['confirm']} role="group" aria-label={t('skills.remove.confirm', { name: skill.name })}>
              <span className={css['note']}>{t('skills.remove.confirm', { name: skill.name })}</span>
              <button type="button" className={css['button']} disabled={removing} onClick={() => { setConfirming(false); onRemove() }}>
                {t('skills.remove.yes')}
              </button>
              <button type="button" className={css['button']} onClick={() => { setConfirming(false) }}>
                {t('skills.remove.no')}
              </button>
            </span>
          ) : null}
        </span>
      </div>
      <p className={css['description']}>{skill.description}</p>
      {skill.directory === undefined ? null : <code className={css['path']}>{skill.directory}</code>}
    </li>
  )
}
