// @vitest-environment jsdom

/** The section component: rows, toggles, status phases, and the add form. */

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector } from '@xlaunch/client-test-runtime'
import { createSnapshotStore } from '@xlaunch/client-store'
import { McpServersSection } from '../src/client/McpServersSection.tsx'
import type { McpServersSectionProps } from '../src/client/McpServersSection.tsx'
import type { McpServersState } from '../src/client/mcp-servers-controller.ts'
import type { McpServerValue } from '@xlaunch/mcp-servers/types'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

/** Interpolating stand-in for the locale-bound translate the renderer binds. */
const t = (key: keyof typeof en, params?: Record<string, string | number>): string => {
  let text: string = en[key]
  for (const [name, value] of Object.entries(params ?? {})) {
    text = text.replaceAll(`{${name}}`, String(value))
  }
  return text
}

function server(overrides: Partial<McpServerValue> & { serverName: string }): McpServerValue {
  return { transport: 'stdio', target: `run-${overrides.serverName}`, status: { phase: 'connecting', attempt: 1 }, ...overrides }
}

function state(overrides: Partial<McpServersState> = {}): McpServersState {
  return {
    available: true,
    writable: true,
    status: { kind: 'ready', servers: [] },
    saving: false,
    writeProblem: undefined,
    enabledByServer: {},
    ...overrides,
  }
}

function renderSection(current: McpServersState, actions = {
  reload: vi.fn(),
  add: vi.fn((): Promise<boolean> => Promise.resolve(true)),
  remove: vi.fn(),
  setEnabled: vi.fn(),
}) {
  const store = createSnapshotStore<McpServersState>(current)
  const props = {
    ...actions,
    t,
    useMcpServers: bindSnapshotSelector(store),
  } as unknown as McpServersSectionProps
  render(<McpServersSection {...props} />)
  return { actions, store }
}

describe('McpServersSection', () => {
  it('says so when the deployment serves no MCP management', () => {
    renderSection(state({ available: false }))

    expect(screen.getByText(en.absent)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('renders each server with its transport, target, and connection phase', () => {
    renderSection(state({
      status: {
        kind: 'ready',
        servers: [
          server({ serverName: 'a', status: { phase: 'connected', toolCount: 3 } }),
          server({ serverName: 'b', transport: 'streamable-http', target: 'http://x/mcp', status: { phase: 'retrying', attempt: 2, maxAttempts: 10, delayMs: 4000 } }),
        ],
      },
    }))

    expect(screen.getByText('a')).toBeTruthy()
    expect(screen.getByText('Connected · 3 tools')).toBeTruthy()
    expect(screen.getByText('b')).toBeTruthy()
    expect(screen.getByText('http://x/mcp')).toBeTruthy()
    expect(screen.getByText('Retrying (2/10)')).toBeTruthy()
  })

  it('shows the running error text of a failing connection', () => {
    renderSection(state({
      status: {
        kind: 'ready',
        servers: [server({ serverName: 'a', status: { phase: 'retrying', attempt: 1, maxAttempts: 10, delayMs: 500, error: 'spawn ENOENT' } })],
      },
    }))

    expect(screen.getByText('spawn ENOENT')).toBeTruthy()
  })

  it('marks a disabled server and its phase without the stopped-reason line', () => {
    renderSection(state({
      status: {
        kind: 'ready',
        servers: [server({ serverName: 'a', status: { phase: 'stopped', reason: 'disabled' } })],
      },
      enabledByServer: { a: false },
    }))

    const row = screen.getByText('a').closest('li')!
    expect(row.getAttribute('data-disabled')).toBe('')
    // The phase tag and the toggle both read Off inside the disabled row.
    expect(within(row).getAllByText(en['phase.disabled']).length).toBeGreaterThan(0)
    expect(screen.queryByText('Stopped trying to connect: disabled. Remove and re-add the server to start it again.')).toBeNull()
  })

  it('reports a stopped server with its reason', () => {
    renderSection(state({
      status: {
        kind: 'ready',
        servers: [server({ serverName: 'a', status: { phase: 'stopped', reason: 'attempts-exhausted' } })],
      },
    }))

    expect(screen.getByText('Stopped trying to connect: attempts-exhausted. Remove and re-add the server to start it again.')).toBeTruthy()
  })

  it('toggles a server on and off without touching its configuration', () => {
    const { actions } = renderSection(state({
      status: { kind: 'ready', servers: [server({ serverName: 'a', status: { phase: 'connected', toolCount: 1 } })] },
      enabledByServer: { a: true },
    }))

    const toggle = screen.getByRole('button', { name: en['toggle.on'] })
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(toggle)
    expect(actions.setEnabled).toHaveBeenCalledWith('a', false)
  })

  it('offers the switch back on for a disabled server', () => {
    const { actions } = renderSection(state({
      status: { kind: 'ready', servers: [server({ serverName: 'a', status: { phase: 'stopped', reason: 'disabled' } })] },
      enabledByServer: { a: false },
    }))

    const toggle = screen.getByRole('button', { name: en['toggle.off'] })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toggle)
    expect(actions.setEnabled).toHaveBeenCalledWith('a', true)
  })

  it('removes a server', () => {
    const { actions } = renderSection(state({
      status: { kind: 'ready', servers: [server({ serverName: 'a' })] },
    }))

    fireEvent.click(screen.getByRole('button', { name: en.remove }))
    expect(actions.remove).toHaveBeenCalledWith('a')
  })

  it('disables the write controls while the document is read-only', () => {
    renderSection(state({ writable: false, status: { kind: 'ready', servers: [server({ serverName: 'a' })] } }))

    expect(screen.getByText(en.readOnly)).toBeTruthy()
    // Reading the states again is a read, so the reload button stays live.
    expect(screen.getByRole('button', { name: en.reload }).hasAttribute('disabled')).toBe(false)
    for (const name of [en['toggle.on'], en.remove, en['add.submit']]) {
      expect(screen.getByRole('button', { name }).hasAttribute('disabled')).toBe(true)
    }
  })

  it('reports a failed status read instead of an empty list', () => {
    renderSection(state({ status: { kind: 'failed', message: 'gateway/internal: no provider' } }))

    expect(screen.getByText('Could not read server state: gateway/internal: no provider')).toBeTruthy()
  })

  it('announces the first read while it is in flight', () => {
    renderSection(state({ status: { kind: 'loading' } }))

    expect(screen.getByText(en.loading)).toBeTruthy()
  })

  it('adds a stdio server from the form', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'github' } })
    fireEvent.change(screen.getByLabelText(en['field.command']), { target: { value: 'npx' } })
    fireEvent.change(screen.getByLabelText(en['field.args']), { target: { value: '-y\n@modelcontextprotocol/server-github\n\n' } })
    fireEvent.change(screen.getByLabelText(en['field.env']), { target: { value: 'GITHUB_TOKEN=t' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).toHaveBeenCalledWith({
      transport: 'stdio',
      serverName: 'github',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      env: { GITHUB_TOKEN: 't' },
    })
  })

  it('refuses an incomplete form before anything is written', () => {
    const { actions } = renderSection(state())

    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).not.toHaveBeenCalled()
    expect(screen.getByText(en['problem.name'])).toBeTruthy()
  })

  it('refuses a server name the host would refuse', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'not a name!' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).not.toHaveBeenCalled()
    expect(screen.getByText(en['problem.name'])).toBeTruthy()
  })

  it('refuses a stdio form without a command', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'ok-name' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).not.toHaveBeenCalled()
    expect(screen.getByText(en['problem.command'])).toBeTruthy()
  })

  it('adds a stdio server without the optional fields', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'bare' } })
    fireEvent.change(screen.getByLabelText(en['field.command']), { target: { value: 'serve' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).toHaveBeenCalledWith({ transport: 'stdio', serverName: 'bare', command: 'serve' })
  })

  it('names the pair line the form cannot parse', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'ok-name' } })
    fireEvent.change(screen.getByLabelText(en['field.command']), { target: { value: 'run' } })
    fireEvent.change(screen.getByLabelText(en['field.env']), { target: { value: 'A=1\nbroken' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).not.toHaveBeenCalled()
    expect(screen.getByText('This line is not a valid pair: broken')).toBeTruthy()
  })

  it('adds an HTTP server with headers', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.transport']), { target: { value: 'streamable-http' } })
    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'web' } })
    fireEvent.change(screen.getByLabelText(en['field.url']), { target: { value: 'http://localhost:3000/mcp' } })
    fireEvent.change(screen.getByLabelText(en['field.headers']), { target: { value: 'Authorization: Bearer t' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).toHaveBeenCalledWith({
      transport: 'streamable-http',
      serverName: 'web',
      url: 'http://localhost:3000/mcp',
      headers: { Authorization: 'Bearer t' },
    })
  })

  it('adds an HTTP server without headers', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.transport']), { target: { value: 'streamable-http' } })
    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'web' } })
    fireEvent.change(screen.getByLabelText(en['field.url']), { target: { value: 'http://localhost:3000/mcp' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).toHaveBeenCalledWith({
      transport: 'streamable-http',
      serverName: 'web',
      url: 'http://localhost:3000/mcp',
    })
  })

  it('refuses an HTTP server whose URL is not http(s)', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.transport']), { target: { value: 'streamable-http' } })
    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'web' } })
    fireEvent.change(screen.getByLabelText(en['field.url']), { target: { value: 'ftp://localhost/mcp' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).not.toHaveBeenCalled()
    expect(screen.getByText(en['problem.url'])).toBeTruthy()
  })

  it('switches the form back to stdio and adds a local server', () => {
    const { actions } = renderSection(state())

    fireEvent.change(screen.getByLabelText(en['field.transport']), { target: { value: 'streamable-http' } })
    fireEvent.change(screen.getByLabelText(en['field.transport']), { target: { value: 'stdio' } })
    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'local' } })
    fireEvent.change(screen.getByLabelText(en['field.command']), { target: { value: 'serve' } })
    fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))

    expect(actions.add).toHaveBeenCalledWith({ transport: 'stdio', serverName: 'local', command: 'serve' })
  })

  it('re-reads the states on demand', () => {
    const { actions } = renderSection(state())

    fireEvent.click(screen.getByRole('button', { name: en.reload }))
    expect(actions.reload).toHaveBeenCalledTimes(1)
  })

  it('names the server the host did not keep, by action', () => {
    renderSection(state({
      writeProblem: { kind: 'refused', action: 'add', name: 'dup' },
      status: { kind: 'ready', servers: [server({ serverName: 'kept' })] },
    }))

    expect(screen.getByText('The host did not keep dup. The name must be unique and every field valid.')).toBeTruthy()
  })

  it('names the server a refused remove kept', () => {
    renderSection(state({ writeProblem: { kind: 'refused', action: 'remove', name: 'kept' } }))
    expect(screen.getByText('The host did not remove kept.')).toBeTruthy()
  })

  it('names the server a refused toggle left untouched', () => {
    renderSection(state({ writeProblem: { kind: 'refused', action: 'toggle', name: 'kept' } }))
    expect(screen.getByText('The host did not change whether kept is enabled.')).toBeTruthy()
  })

  it('renders a stale write without blaming a server', () => {
    renderSection(state({ writeProblem: { kind: 'conflict', message: 'moved on' } }))
    expect(screen.getByText('The server list changed elsewhere in the meantime and was read again; retry.')).toBeTruthy()
  })

  it('renders a transport failure without blaming a server', () => {
    renderSection(state({ writeProblem: { kind: 'failed', message: 'Error: host gone' } }))
    expect(screen.getByText('The change did not reach the host: Error: host gone')).toBeTruthy()
  })

  it('keeps the form input when the host refuses the add', async () => {
    const { actions } = renderSection(state(), {
      reload: vi.fn(),
      add: vi.fn((): Promise<boolean> => Promise.resolve(false)),
      remove: vi.fn(),
      setEnabled: vi.fn(),
    })
    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'dup' } })
    fireEvent.change(screen.getByLabelText(en['field.command']), { target: { value: 'run' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))
    })
    expect(actions.add).toHaveBeenCalled()
    expect(screen.getByLabelText<HTMLInputElement>(en['field.name']).value).toBe('dup')
    expect(screen.getByLabelText<HTMLInputElement>(en['field.command']).value).toBe('run')
  })

  it('clears the form input when the host keeps the add', async () => {
    const { actions } = renderSection(state(), {
      reload: vi.fn(),
      add: vi.fn((): Promise<boolean> => Promise.resolve(true)),
      remove: vi.fn(),
      setEnabled: vi.fn(),
    })
    fireEvent.change(screen.getByLabelText(en['field.name']), { target: { value: 'fresh' } })
    fireEvent.change(screen.getByLabelText(en['field.command']), { target: { value: 'run' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: en['add.submit'] }))
    })
    expect(actions.add).toHaveBeenCalled()
    expect(screen.getByLabelText<HTMLInputElement>(en['field.name']).value).toBe('')
  })

  it('keeps the toggle reachable for a server the form just saved', async () => {
    const { store } = renderSection(state())

    await act(async () => {
      store.update((draft) => {
        const next = state({
          status: {
            kind: 'ready',
            servers: [server({ serverName: 'fresh', status: { phase: 'connecting', attempt: 1 } })],
          },
          enabledByServer: { fresh: true },
        })
        Object.assign(draft, next)
      })
    })

    expect(screen.getByRole('button', { name: en['toggle.on'] })).toBeTruthy()
  })
})
