/**
 * Registry tests for `@xlaunch/shell-env`: built-in facts, contributor
 * ownership and validation, collection ordering, effect-scoped disposal, and
 * the explicit disposer contract.
 */

import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@xlaunch/cordis'
import { ToolCallId } from '@xlaunch/llm'
import type { Agent } from '@xlaunch/agent'
import { SESSION_FORMAT_VERSION } from '@xlaunch/session'
import type { ToolExecution } from '@xlaunch/tools'
import { ShellEnvRegistry } from '@xlaunch/shell-env'
import * as BashEnvPlugin from '@xlaunch/shell-env'

const testToolSignal = new AbortController().signal

afterEach(() => vi.unstubAllEnvs())

function execution(sessionId?: string): ToolExecution {
  return {
    signal: testToolSignal,
    token: Symbol('bash-env-test') as ToolExecution['token'],
    callId: ToolCallId('bash-env-call'),
    rootCallId: ToolCallId('bash-env-call'),
    name: 'bash',
    arguments: { command: 'true' },
    ...(sessionId === undefined
      ? {}
      : {
        agent: {
          session: {
            header: { version: SESSION_FORMAT_VERSION, id: sessionId, createdAt: 0, isSeeded: false },
          },
        } as unknown as Agent,
      }),
  }
}

describe('ShellEnvRegistry', () => {
  it('collects unconditional shell facts and the current agent session id', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { xlaunchHome: './test-xlaunch-home' })

    expect(registry.collect(execution())).toEqual({
      XLAUNCH_HOME: resolve('./test-xlaunch-home'),
      XLAUNCH_SHELL: '1',
    })
    expect(registry.collect(execution('session-a'))).toEqual({
      XLAUNCH_HOME: resolve('./test-xlaunch-home'),
      XLAUNCH_SESSION_ID: 'session-a',
      XLAUNCH_SHELL: '1',
    })
  })

  it('resolves XLAUNCH_HOME from the ambient override or the user-home default', () => {
    vi.stubEnv('XLAUNCH_HOME', './ambient-xlaunch-home')
    const fromEnvironment = new ShellEnvRegistry(new Context())
    expect(fromEnvironment.collect(execution()).XLAUNCH_HOME).toBe(resolve('./ambient-xlaunch-home'))

    vi.stubEnv('XLAUNCH_HOME', undefined)
    const fromDefault = new ShellEnvRegistry(new Context())
    expect(fromDefault.collect(execution()).XLAUNCH_HOME).toBe(join(homedir(), '.xlaunch'))
  })

  it('collects declared contributor variables and omits unavailable values', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { xlaunchHome: './test-xlaunch-home' })
    registry.register({
      name: 'optional-session-fact',
      variables: {
        XLAUNCH_SESSION_OPTIONAL: { description: 'Optional session-scoped test fact.' },
      },
      resolve: exec => exec.agent === undefined ? {} : { XLAUNCH_SESSION_OPTIONAL: exec.agent.session.header.id },
    })
    registry.register({
      name: 'always-available-fact',
      variables: {
        XLAUNCH_ALWAYS_AVAILABLE: { description: 'Always-available test fact.' },
      },
      resolve: () => ({ XLAUNCH_ALWAYS_AVAILABLE: 'yes' }),
    })

    expect(registry.collect(execution())).not.toHaveProperty('XLAUNCH_SESSION_OPTIONAL')
    expect(registry.collect(execution()).XLAUNCH_ALWAYS_AVAILABLE).toBe('yes')
    expect(registry.collect(execution('session-b')).XLAUNCH_SESSION_OPTIONAL).toBe('session-b')
    expect(registry.list()).toEqual([
      {
        contributor: 'always-available-fact',
        description: 'Always-available test fact.',
        key: 'XLAUNCH_ALWAYS_AVAILABLE',
      },
      {
        contributor: 'optional-session-fact',
        description: 'Optional session-scoped test fact.',
        key: 'XLAUNCH_SESSION_OPTIONAL',
      },
    ])
  })

  it('rejects duplicate variable ownership at registration time', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { xlaunchHome: './test-xlaunch-home' })
    registry.register({
      name: 'first',
      variables: { XLAUNCH_SHARED: { description: 'First owner.' } },
      resolve: () => ({ XLAUNCH_SHARED: 'first' }),
    })

    expect(() => registry.register({
      name: 'second',
      variables: { XLAUNCH_SHARED: { description: 'Second owner.' } },
      resolve: () => ({ XLAUNCH_SHARED: 'second' }),
    })).toThrow(/XLAUNCH_SHARED.*first.*second|XLAUNCH_SHARED.*second.*first/)
  })

  it('rejects duplicate contributor names and malformed declarations', () => {
    const registry = new ShellEnvRegistry(new Context(), { xlaunchHome: './test-xlaunch-home' })
    registry.register({
      name: 'declared',
      variables: { XLAUNCH_DECLARED: { description: 'Declared fact.' } },
      resolve: () => ({}),
    })

    expect(() => registry.register({
      name: 'declared',
      variables: { XLAUNCH_ANOTHER: { description: 'Another fact.' } },
      resolve: () => ({}),
    })).toThrow(/already registered/)
    expect(() => registry.register({
      name: ' ',
      variables: { XLAUNCH_BLANK_NAME: { description: 'Blank owner.' } },
      resolve: () => ({}),
    })).toThrow(/name must be non-empty/)
    expect(() => registry.register({
      name: 'invalid-key',
      variables: { xlaunch_invalid: { description: 'Invalid key.' } } as unknown as Record<'XLAUNCH_INVALID', { description: string }>,
      resolve: () => ({}),
    })).toThrow(/invalid key/)
    expect(() => registry.register({
      name: 'reserved-key',
      variables: { XLAUNCH_HOME: { description: 'Reserved key.' } },
      resolve: () => ({}),
    })).toThrow(/reserved key/)
    expect(() => registry.register({
      name: 'blank-description',
      variables: { XLAUNCH_BLANK_DESCRIPTION: { description: ' ' } },
      resolve: () => ({}),
    })).toThrow(/must describe/)
  })

  it('rejects undeclared variables returned by a contributor', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { xlaunchHome: './test-xlaunch-home' })
    registry.register({
      name: 'drifted-provider',
      variables: { XLAUNCH_DECLARED: { description: 'Declared fact.' } },
      resolve: () => ({ XLAUNCH_UNDECLARED: 'bad' }),
    })

    expect(() => registry.collect(execution())).toThrow(/drifted-provider.*XLAUNCH_UNDECLARED/)
  })

  it('rejects non-string values returned by a contributor', () => {
    const registry = new ShellEnvRegistry(new Context(), { xlaunchHome: './test-xlaunch-home' })
    registry.register({
      name: 'wrong-value-type',
      variables: { XLAUNCH_STRING: { description: 'String fact.' } },
      resolve: () => ({ XLAUNCH_STRING: 42 }) as unknown as Record<'XLAUNCH_STRING', string>,
    })

    expect(() => registry.collect(execution())).toThrow(/wrong-value-type.*non-string.*XLAUNCH_STRING/)
  })

  it('removes an effect-scoped contributor when its plugin is disposed', async () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { xlaunchHome: './test-xlaunch-home' })
    const fiber = await ctx.plugin({
      inject: ['shellEnv'],
      apply(inner: Context) {
        inner.shellEnv.register({
          name: 'temporary',
          variables: { XLAUNCH_TEMPORARY: { description: 'Temporary fact.' } },
          resolve: () => ({ XLAUNCH_TEMPORARY: 'present' }),
        })
      },
    })

    expect(registry.collect(execution()).XLAUNCH_TEMPORARY).toBe('present')
    await fiber.dispose()
    expect(registry.collect(execution())).not.toHaveProperty('XLAUNCH_TEMPORARY')
  })

  it('returns an explicit contributor disposer', () => {
    const registry = new ShellEnvRegistry(new Context(), { xlaunchHome: './test-xlaunch-home' })
    const dispose = registry.register({
      name: 'explicit-disposal',
      variables: { XLAUNCH_EXPLICIT_DISPOSAL: { description: 'Explicitly disposed fact.' } },
      resolve: () => ({ XLAUNCH_EXPLICIT_DISPOSAL: 'present' }),
    })

    expect(registry.collect(execution()).XLAUNCH_EXPLICIT_DISPOSAL).toBe('present')
    dispose()
    expect(registry.collect(execution())).not.toHaveProperty('XLAUNCH_EXPLICIT_DISPOSAL')
  })

  it('the plugin registers the service with no contributors on load', async () => {
    const ctx = new Context()
    await ctx.plugin(BashEnvPlugin)
    expect(ctx.shellEnv).toBeInstanceOf(ShellEnvRegistry)
    expect(ctx.shellEnv.list()).toEqual([])
  })
})
