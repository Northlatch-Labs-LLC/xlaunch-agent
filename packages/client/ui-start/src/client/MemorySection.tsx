/**
 * Memory settings section: the instruction files the agent reads at the start
 * of every session, listed per project and edited in place.
 *
 * @module @xlaunch/client-ui-start/MemorySection
 */

import { Tag } from '@xlaunch/client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { MemoryFileValue } from '@xlaunch/api-capabilities-controller/types'
import type { MemoryState } from './memory-controller.ts'
import css from './SkillsSection.module.css'
import form from './McpServersSection.module.css'

/** What the registration supplies to the section. */
export interface MemorySectionInjected {
  selectProject: (workspaceId: string | undefined) => void
  reload: () => void
  open: (file: MemoryFileValue) => void
  edit: (draft: string) => void
  save: () => void
  closeEditor: () => void
  hooks: {
    /** Section state, bound by the renderer as useMemory. */
    memory: HostObservable<MemoryState>
  }
}

/** Props the renderer binds for the section. */
export type MemorySectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
  & InjectFace<MemorySectionInjected>

/** UTF-8 byte length of a string, as the Host will count it. */
function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

/**
 * Render the Memory section.
 * @param props - locale copy, the section state, and its actions.
 * @returns the section element tree.
 */
export function MemorySection(props: MemorySectionProps) {
  const { t } = props
  const state = props.useMemory(value => value)
  const { files, editor } = state
  const maxBytes = files.kind === 'ready' ? files.value.maxBytes : undefined

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('memory.title')}</h2>
      <p className={css['intro']}>{t('memory.intro')}</p>

      <div className={css['bar']}>
        <label className={css['label']} htmlFor="memory-settings-project">{t('memory.project')}</label>
        <select
          id="memory-settings-project"
          className={css['select']}
          value={state.workspaceId ?? ''}
          onChange={(event) => { props.selectProject(event.target.value === '' ? undefined : event.target.value) }}
        >
          <option value="">{t('memory.project.none')}</option>
          {state.projects.map(project => (
            <option key={project.workspaceId} value={project.workspaceId}>{project.title}</option>
          ))}
        </select>
        <button type="button" className={css['button']} onClick={props.reload}>{t('memory.reload')}</button>
      </div>

      {files.kind === 'loading' ? <p className={css['note']} role="status">{t('memory.loading')}</p> : null}
      {files.kind === 'failed'
        ? <p className={css['error']} role="alert">{t('memory.failed', { message: files.message })}</p>
        : null}
      {files.kind === 'ready'
        ? (
          <ul className={css['list']}>
            {files.value.files.map(file => (
              <li key={file.path} className={css['skill']}>
                <div className={css['skillHead']}>
                  <span className={css['name']}>{file.displayPath}</span>
                  <Tag tone="neutral">{file.scope === 'user' ? t('memory.scope.user') : t('memory.scope.project')}</Tag>
                  <Tag tone="quiet">
                    {file.exists && file.bytes !== undefined
                      ? t('memory.bytes', { bytes: file.bytes.toLocaleString() })
                      : t('memory.missing')}
                  </Tag>
                  <span className={form['spacer']} />
                  <button type="button" className={css['button']} onClick={() => { props.open(file) }}>
                    {file.exists ? t('memory.edit') : t('memory.create')}
                  </button>
                </div>
                <code className={css['path']}>{file.path}</code>
              </li>
            ))}
          </ul>
        )
        : null}

      {editor.kind === 'opening' ? <p className={css['note']} role="status">{t('memory.opening')}</p> : null}
      {editor.kind === 'failed'
        ? <p className={css['error']} role="alert">{t('memory.openFailed', { message: editor.message })}</p>
        : null}
      {editor.kind === 'open'
        ? (() => {
          const { value } = editor
          const bytes = byteLength(value.draft)
          const tooLarge = maxBytes !== undefined && bytes > maxBytes
          const dirty = value.draft !== value.saved
          return (
            <div className={form['form']}>
              <h3 className={css['subheading']}>{value.file.displayPath}</h3>
              {value.file.exists ? null : <p className={css['note']}>{t('memory.newFile')}</p>}
              <textarea
                className={form['editor']}
                aria-label={value.file.displayPath}
                rows={18}
                value={value.draft}
                disabled={value.saving}
                spellCheck={false}
                onChange={(event) => { props.edit(event.target.value) }}
              />
              <p className={tooLarge ? css['error'] : css['note']}>
                {maxBytes === undefined
                  ? t('memory.size', { bytes: bytes.toLocaleString() })
                  : t('memory.sizeOf', { bytes: bytes.toLocaleString(), max: maxBytes.toLocaleString() })}
              </p>
              {value.saveError === undefined
                ? null
                : <p className={css['error']} role="alert">{t('memory.saveFailed', { message: value.saveError })}</p>}
              <div className={css['bar']}>
                <button
                  type="button"
                  className={css['button']}
                  disabled={!dirty || tooLarge || value.saving}
                  onClick={props.save}
                >
                  {value.saving ? t('memory.saving') : t('memory.save')}
                </button>
                <button type="button" className={css['button']} disabled={value.saving} onClick={props.closeEditor}>
                  {dirty ? t('memory.discard') : t('memory.close')}
                </button>
              </div>
            </div>
          )
        })()
        : null}
    </div>
  )
}
