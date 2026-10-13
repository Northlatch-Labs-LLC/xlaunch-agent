/**
 * MCP Servers settings section: the external tool servers a person has added,
 * what each one is doing right now, its enable toggle, and the form that adds
 * another.
 *
 * @module @xlaunch/client-ui-settings-mcp/McpServersSection
 */

import { useState } from 'react'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { McpServerValue } from '@xlaunch/mcp-servers/types'
import { parsePairs, type McpServerConnection, type McpServersState } from './mcp-servers-controller.ts'
import css from './McpServersSection.module.css'

/** What the registration supplies to the section. */
export interface McpServersSectionInjected {
  reload: () => void
  /**
   * Add one server as the form built it.
   * @returns whether the Host kept the write; a refused add keeps the form's input.
   */
  add: (entry: McpServerConnection) => Promise<boolean>
  remove: (serverName: string) => void
  setEnabled: (serverName: string, enabled: boolean) => void
  hooks: {
    /** Section state, bound by the renderer as useMcpServers. */
    mcpServers: HostObservable<McpServersState>
  }
}

/** Props the renderer binds for the section. */
export type McpServersSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'settings.mcp'>
  & InjectFace<McpServersSectionInjected>

/** The Host's server-name rule, mirrored so the form can say why a name is refused before it is sent. */
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/

/**
 * Render the MCP Servers section.
 * @param props - locale copy, the section state, and its actions.
 * @returns the section element tree.
 */
export function McpServersSection(props: McpServersSectionProps) {
  const { t } = props
  const state = props.useMcpServers(value => value)
  const canWrite = state.available && state.writable && !state.saving

  return (
    <div className={css['section']}>
      <h2 className={css['heading']}>{t('title')}</h2>
      <p className={css['intro']}>{t('intro')}</p>

      {!state.available ? <p className={css['note']}>{t('absent')}</p> : (
        <>
          <div className={css['bar']}>
            <button type="button" className={css['button']} onClick={props.reload}>{t('reload')}</button>
          </div>
          {state.status.kind === 'loading' ? <p className={css['note']} role="status">{t('loading')}</p> : null}
          {state.status.kind === 'failed'
            ? <p className={css['error']} role="alert">{t('failed', { message: state.status.message })}</p>
            : null}
          {state.status.kind === 'ready'
            ? state.status.servers.length === 0
              ? <p className={css['note']}>{t('none')}</p>
              : (
                <ul className={css['list']}>
                  {state.status.servers.map(server => (
                    <ServerRow
                      key={server.serverName}
                      server={server}
                      enabled={state.enabledByServer[server.serverName] ?? true}
                      t={t}
                      disabled={!canWrite}
                      onToggle={(enabled) => { props.setEnabled(server.serverName, enabled) }}
                      onRemove={() => { props.remove(server.serverName) }}
                    />
                  ))}
                </ul>
              )
            : null}

          <h3 className={css['subheading']}>{t('add')}</h3>
          {!state.writable ? <p className={css['note']} role="status">{t('readOnly')}</p> : null}
          <AddForm t={t} disabled={!canWrite} onAdd={props.add} />
          {state.writeProblem === undefined ? null : state.writeProblem.kind === 'refused' ? (
            <p className={css['error']} role="alert">
              {state.writeProblem.action === 'add'
                ? t('rejected.add', { name: state.writeProblem.name })
                : state.writeProblem.action === 'remove'
                  ? t('rejected.remove', { name: state.writeProblem.name })
                  : t('rejected.toggle', { name: state.writeProblem.name })}
            </p>
          ) : state.writeProblem.kind === 'conflict' ? (
            <p className={css['error']} role="alert">{t('conflict')}</p>
          ) : (
            <p className={css['error']} role="alert">{t('writeFailed', { message: state.writeProblem.message })}</p>
          )}
        </>
      )}
    </div>
  )
}

/** One configured server: its namespace, what it connects to, its live state, and its toggle. */
function ServerRow({ server, enabled, t, disabled, onToggle, onRemove }: {
  server: McpServerValue
  enabled: boolean
  t: McpServersSectionProps['t']
  disabled: boolean
  onToggle: (enabled: boolean) => void
  onRemove: () => void
}) {
  const { status } = server
  return (
    <li className={css['skill']} data-disabled={enabled ? undefined : ''}>
      <div className={css['skillHead']}>
        <span className={css['name']}>{server.serverName}</span>
        <Tag tone="neutral">{server.transport === 'stdio' ? t('transport.stdio') : t('transport.http')}</Tag>
        <Tag tone={status.phase === 'connected' ? 'neutral' : 'quiet'}>
          {status.phase === 'connected'
            ? t('phase.connected', { count: status.toolCount })
            : status.phase === 'connecting'
              ? t('phase.connecting', { attempt: status.attempt })
              : status.phase === 'stopped'
                ? status.reason === 'disabled' ? t('phase.disabled') : t('phase.stopped')
                : t('phase.retrying', { attempt: status.attempt, max: status.maxAttempts })}
        </Tag>
        <span className={css['spacer']} />
        <button
          type="button"
          className={css['toggle']}
          aria-pressed={enabled}
          disabled={disabled}
          title={t('toggle.hint')}
          onClick={() => { onToggle(!enabled) }}
        >
          {enabled ? t('toggle.on') : t('toggle.off')}
        </button>
        <button type="button" className={css['button']} disabled={disabled} onClick={onRemove}>
          {t('remove')}
        </button>
      </div>
      <code className={css['path']}>{server.target}</code>
      {status.phase === 'stopped' && status.reason !== 'disabled'
        ? <p className={css['error']}>{t('stopped.reason', { reason: status.reason })}</p>
        : null}
      {(status.phase === 'stopped' || status.phase === 'retrying') && status.error !== undefined
        ? <p className={css['error']}>{status.error}</p>
        : null}
    </li>
  )
}

/** The add-server form. Nothing is written until it is submitted with a complete, well-formed entry. */
function AddForm({ t, disabled, onAdd }: {
  t: McpServersSectionProps['t']
  disabled: boolean
  onAdd: (entry: McpServerConnection) => Promise<boolean>
}) {
  const [transport, setTransport] = useState<'stdio' | 'streamable-http'>('stdio')
  const [serverName, setServerName] = useState('')
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState('')
  const [url, setUrl] = useState('')
  const [pairs, setPairs] = useState('')
  const [problem, setProblem] = useState<string>()

  const submit = async (): Promise<void> => {
    const name = serverName.trim()
    if (!SERVER_NAME.test(name)) {
      setProblem(t('problem.name'))
      return
    }
    const parsed = parsePairs(pairs, transport === 'stdio' ? '=' : ':')
    if (!parsed.ok) {
      setProblem(t('problem.pair', { line: parsed.line }))
      return
    }
    const extra = Object.keys(parsed.value).length === 0 ? undefined : parsed.value
    let entry: McpServerConnection
    if (transport === 'stdio') {
      if (command.trim() === '') {
        setProblem(t('problem.command'))
        return
      }
      const list = args.split('\n').map(line => line.trim()).filter(line => line !== '')
      entry = {
        transport,
        serverName: name,
        command: command.trim(),
        ...list.length === 0 ? {} : { args: list },
        ...extra === undefined ? {} : { env: extra },
      }
    } else {
      if (!/^https?:\/\//.test(url.trim())) {
        setProblem(t('problem.url'))
        return
      }
      entry = {
        transport,
        serverName: name,
        url: url.trim(),
        ...extra === undefined ? {} : { headers: extra },
      }
    }
    // The fields stay as typed unless the Host kept the write: a refused add
    // is the user's input to correct, not a blank form to retype.
    if (await onAdd(entry)) {
      setProblem(undefined)
      setServerName('')
      setCommand('')
      setArgs('')
      setUrl('')
      setPairs('')
    }
  }

  return (
    <form
      className={css['form']}
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className={css['field']}>
        <label className={css['label']} htmlFor="mcp-add-transport">{t('field.transport')}</label>
        <select
          id="mcp-add-transport"
          className={css['select']}
          value={transport}
          disabled={disabled}
          onChange={(event) => { setTransport(event.target.value === 'stdio' ? 'stdio' : 'streamable-http') }}
        >
          <option value="stdio">{t('transport.stdio')}</option>
          <option value="streamable-http">{t('transport.http')}</option>
        </select>
      </div>
      <div className={css['field']}>
        <label className={css['label']} htmlFor="mcp-add-name">{t('field.name')}</label>
        <input
          id="mcp-add-name"
          className={css['input']}
          type="text"
          value={serverName}
          disabled={disabled}
          onChange={(event) => { setServerName(event.target.value) }}
        />
        <span className={css['note']}>{t('field.name.hint')}</span>
      </div>
      {transport === 'stdio'
        ? (
          <>
            <div className={css['field']}>
              <label className={css['label']} htmlFor="mcp-add-command">{t('field.command')}</label>
              <input
                id="mcp-add-command"
                className={css['input']}
                type="text"
                value={command}
                disabled={disabled}
                onChange={(event) => { setCommand(event.target.value) }}
              />
            </div>
            <div className={css['field']}>
              <label className={css['label']} htmlFor="mcp-add-args">{t('field.args')}</label>
              <textarea
                id="mcp-add-args"
                className={css['area']}
                rows={3}
                value={args}
                disabled={disabled}
                onChange={(event) => { setArgs(event.target.value) }}
              />
              <span className={css['note']}>{t('field.args.hint')}</span>
            </div>
          </>
        )
        : (
          <div className={css['field']}>
            <label className={css['label']} htmlFor="mcp-add-url">{t('field.url')}</label>
            <input
              id="mcp-add-url"
              className={css['input']}
              type="text"
              value={url}
              disabled={disabled}
              onChange={(event) => { setUrl(event.target.value) }}
            />
          </div>
        )}
      <div className={css['field']}>
        <label className={css['label']} htmlFor="mcp-add-pairs">
          {transport === 'stdio' ? t('field.env') : t('field.headers')}
        </label>
        <textarea
          id="mcp-add-pairs"
          className={css['area']}
          rows={3}
          value={pairs}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => { setPairs(event.target.value) }}
        />
        <span className={css['note']}>
          {transport === 'stdio' ? t('field.env.hint') : t('field.headers.hint')}
        </span>
      </div>
      {problem === undefined ? null : <p className={css['error']} role="alert">{problem}</p>}
      <div className={css['bar']}>
        <button type="submit" className={css['button']} disabled={disabled}>{t('add.submit')}</button>
      </div>
    </form>
  )
}
