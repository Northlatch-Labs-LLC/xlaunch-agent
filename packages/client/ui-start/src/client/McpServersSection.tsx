/**
 * MCP Servers settings section: the external tool servers a person has added,
 * what each one is doing right now, and the form that adds another.
 *
 * @module @xlaunch/client-ui-start/McpServersSection
 */

import { useState } from 'react'
import { Tag } from '@xlaunch/client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import type { McpServerValue } from '@xlaunch/api-capabilities-controller/types'
import { parsePairs, type McpServerEntry, type McpServersState } from './mcp-servers-controller.ts'
import css from './SkillsSection.module.css'
import form from './McpServersSection.module.css'

/** What the registration supplies to the section. */
export interface McpServersSectionInjected {
  reload: () => void
  add: (entry: McpServerEntry) => void
  remove: (serverName: string) => void
  hooks: {
    /** Section state, bound by the renderer as useMcpServers. */
    mcpServers: HostObservable<McpServersState>
  }
}

/** Props the renderer binds for the section. */
export type McpServersSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'start.points'>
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
      <h2 className={css['heading']}>{t('mcp.title')}</h2>
      <p className={css['intro']}>{t('mcp.intro')}</p>

      {!state.available ? <p className={css['note']}>{t('mcp.absent')}</p> : (
        <>
          <div className={css['bar']}>
            <button type="button" className={css['button']} onClick={props.reload}>{t('mcp.reload')}</button>
          </div>
          {state.status.kind === 'loading' ? <p className={css['note']} role="status">{t('mcp.loading')}</p> : null}
          {state.status.kind === 'failed'
            ? <p className={css['error']} role="alert">{t('mcp.failed', { message: state.status.message })}</p>
            : null}
          {state.status.kind === 'ready'
            ? state.status.servers.length === 0
              ? <p className={css['note']}>{t('mcp.none')}</p>
              : (
                <ul className={css['list']}>
                  {state.status.servers.map(server => (
                    <ServerRow
                      key={server.serverName}
                      server={server}
                      t={t}
                      disabled={!canWrite}
                      onRemove={() => { props.remove(server.serverName) }}
                    />
                  ))}
                </ul>
              )
            : null}

          <h3 className={css['subheading']}>{t('mcp.add')}</h3>
          {!state.writable ? <p className={css['note']} role="status">{t('mcp.readOnly')}</p> : null}
          <AddForm t={t} disabled={!canWrite} onAdd={props.add} />
          {state.rejected === undefined ? null : (
            <p className={css['error']} role="alert">{t('mcp.rejected', { name: state.rejected })}</p>
          )}
        </>
      )}
    </div>
  )
}

/** One configured server: its namespace, what it connects to, and its live state. */
function ServerRow({ server, t, disabled, onRemove }: {
  server: McpServerValue
  t: McpServersSectionProps['t']
  disabled: boolean
  onRemove: () => void
}) {
  const { status } = server
  return (
    <li className={css['skill']}>
      <div className={css['skillHead']}>
        <span className={css['name']}>{server.serverName}</span>
        <Tag tone="neutral">{server.transport === 'stdio' ? t('mcp.transport.stdio') : t('mcp.transport.http')}</Tag>
        <Tag tone={status.phase === 'connected' ? 'neutral' : 'quiet'}>
          {status.phase === 'connected'
            ? t('mcp.phase.connected', { count: status.toolCount })
            : status.phase === 'connecting'
              ? t('mcp.phase.connecting', { attempt: status.attempt })
              : status.phase === 'retrying'
                ? t('mcp.phase.retrying', { attempt: status.attempt, max: status.maxAttempts })
                : t('mcp.phase.stopped')}
        </Tag>
        <span className={form['spacer']} />
        <button type="button" className={css['button']} disabled={disabled} onClick={onRemove}>
          {t('mcp.remove')}
        </button>
      </div>
      <code className={css['path']}>{server.target}</code>
      {status.phase === 'stopped' ? <p className={css['error']}>{t('mcp.stopped.reason', { reason: status.reason })}</p> : null}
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
  onAdd: (entry: McpServerEntry) => void
}) {
  const [transport, setTransport] = useState<'stdio' | 'streamable-http'>('stdio')
  const [serverName, setServerName] = useState('')
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState('')
  const [url, setUrl] = useState('')
  const [pairs, setPairs] = useState('')
  const [problem, setProblem] = useState<string>()

  const submit = (): void => {
    const name = serverName.trim()
    if (!SERVER_NAME.test(name)) {
      setProblem(t('mcp.problem.name'))
      return
    }
    const parsed = parsePairs(pairs, transport === 'stdio' ? '=' : ':')
    if (!parsed.ok) {
      setProblem(t('mcp.problem.pair', { line: parsed.line }))
      return
    }
    const extra = Object.keys(parsed.value).length === 0 ? undefined : parsed.value
    if (transport === 'stdio') {
      if (command.trim() === '') {
        setProblem(t('mcp.problem.command'))
        return
      }
      const list = args.split('\n').map(line => line.trim()).filter(line => line !== '')
      onAdd({
        transport,
        serverName: name,
        command: command.trim(),
        ...list.length === 0 ? {} : { args: list },
        ...extra === undefined ? {} : { env: extra },
      })
    } else {
      if (!/^https?:\/\//.test(url.trim())) {
        setProblem(t('mcp.problem.url'))
        return
      }
      onAdd({
        transport,
        serverName: name,
        url: url.trim(),
        ...extra === undefined ? {} : { headers: extra },
      })
    }
    setProblem(undefined)
    setServerName('')
    setCommand('')
    setArgs('')
    setUrl('')
    setPairs('')
  }

  return (
    <form
      className={form['form']}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <label className={form['field']}>
        <span className={css['label']}>{t('mcp.field.transport')}</span>
        <select
          className={css['select']}
          value={transport}
          disabled={disabled}
          onChange={(event) => { setTransport(event.target.value === 'stdio' ? 'stdio' : 'streamable-http') }}
        >
          <option value="stdio">{t('mcp.transport.stdio')}</option>
          <option value="streamable-http">{t('mcp.transport.http')}</option>
        </select>
      </label>
      <label className={form['field']}>
        <span className={css['label']}>{t('mcp.field.name')}</span>
        <input
          className={css['input']}
          type="text"
          value={serverName}
          disabled={disabled}
          onChange={(event) => { setServerName(event.target.value) }}
        />
        <span className={css['note']}>{t('mcp.field.name.hint')}</span>
      </label>
      {transport === 'stdio'
        ? (
          <>
            <label className={form['field']}>
              <span className={css['label']}>{t('mcp.field.command')}</span>
              <input
                className={css['input']}
                type="text"
                value={command}
                disabled={disabled}
                onChange={(event) => { setCommand(event.target.value) }}
              />
            </label>
            <label className={form['field']}>
              <span className={css['label']}>{t('mcp.field.args')}</span>
              <textarea
                className={form['area']}
                rows={3}
                value={args}
                disabled={disabled}
                onChange={(event) => { setArgs(event.target.value) }}
              />
              <span className={css['note']}>{t('mcp.field.args.hint')}</span>
            </label>
          </>
        )
        : (
          <label className={form['field']}>
            <span className={css['label']}>{t('mcp.field.url')}</span>
            <input
              className={css['input']}
              type="text"
              value={url}
              disabled={disabled}
              onChange={(event) => { setUrl(event.target.value) }}
            />
          </label>
        )}
      <label className={form['field']}>
        <span className={css['label']}>{transport === 'stdio' ? t('mcp.field.env') : t('mcp.field.headers')}</span>
        <textarea
          className={form['area']}
          rows={3}
          value={pairs}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => { setPairs(event.target.value) }}
        />
        <span className={css['note']}>
          {transport === 'stdio' ? t('mcp.field.env.hint') : t('mcp.field.headers.hint')}
        </span>
      </label>
      {problem === undefined ? null : <p className={css['error']} role="alert">{problem}</p>}
      <div className={css['bar']}>
        <button type="submit" className={css['button']} disabled={disabled}>{t('mcp.add.submit')}</button>
      </div>
    </form>
  )
}
