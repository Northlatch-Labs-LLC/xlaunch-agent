import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@xlaunch/cordis'
import Loader from '@xlaunch/cordis-plugin-loader'
import Include from '@xlaunch/cordis-plugin-include'
import { ToolCallId } from '@xlaunch/llm'
import { Session, SessionId } from '@xlaunch/session'
import AgentRegistry from '@xlaunch/agent'
import type { Agent } from '@xlaunch/agent'
import SystemPrompt from '@xlaunch/system-prompt'
import ToolRuntime from '@xlaunch/tools'
import TerminalSessionService from '@xlaunch/terminal'
import SandboxProvider from '@xlaunch/sandbox'
import type { ConfinedArgv, SandboxPolicy } from '@xlaunch/sandbox'
import SandboxPolicyService from '@xlaunch/sandbox-policy'
import SessionProjectionRegistry from '@xlaunch/session-projection'
import LocalSubprocessRuntime from '@xlaunch/subprocess-local'
import * as TerminalLocal from '@xlaunch/terminal-bash'
import * as ToolPty from '@xlaunch/tool-terminal'
import { unsupportedInbox } from '@xlaunch/agent-loop-testkit'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

class PassthroughSandbox extends SandboxProvider {
  confine(argv: readonly string[], _policy: SandboxPolicy): ConfinedArgv {
    return { argv: [...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}

function agent(ctx: Context): Agent {
  const scope = ctx.plugin(() => {})
  const id = SessionId('pty-loader-agent')
  const session = Session.create(id)
  const value: Agent = {
    id, options: {}, session, inbox: unsupportedInbox(),
    status: 'idle',
    ctx: scope.ctx,
    send: () => {},
    followup: () => {}, steer: () => {}, inject: () => {}, cancel() {},
    runMaintenance: job => job(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
  ctx.agents.register(value)
  return value
}

function resultText(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

const suite = process.platform === 'linux' || process.platform === 'darwin' ? describe : describe.skip

suite('terminal real Loader composition through cordis.yml', () => {
  it('boots cordis.yml and preserves shell state across real tool calls', async () => {
    root = await mkdtemp(join(tmpdir(), 'xlaunch-pty-loader-'))
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@xlaunch/agent'",
      "- name: '@xlaunch/system-prompt'",
      "- name: '@xlaunch/tools'",
      "- name: '@xlaunch/terminal'",
      "- name: '@xlaunch/test-sandbox'",
      "- name: '@xlaunch/session-projection'",
      "- name: '@xlaunch/sandbox-policy'",
      '  config:',
      '    mode: danger-full-access',
      `    workspaceRoot: ${JSON.stringify(root)}`,
      "- name: '@xlaunch/subprocess-local'",
      "- name: '@xlaunch/terminal-bash'",
      '  config:',
      '    pollIntervalMs: 10',
      '    exactProbeAfterMs: 20',
      '    idleSilenceMs: 250',
      '    handoffGraceMs: 250',
      '    timeoutMs: 2000',
      '    disposeGraceMs: 500',
      "- name: '@xlaunch/tool-terminal'",
      '',
    ].join('\n'))

    context = new Context()
    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@xlaunch/agent', AgentRegistry],
      ['@xlaunch/system-prompt', SystemPrompt],
      ['@xlaunch/tools', ToolRuntime],
      ['@xlaunch/terminal', TerminalSessionService],
      ['@xlaunch/test-sandbox', PassthroughSandbox],
      ['@xlaunch/session-projection', SessionProjectionRegistry],
      ['@xlaunch/sandbox-policy', SandboxPolicyService],
      ['@xlaunch/subprocess-local', LocalSubprocessRuntime],
      ['@xlaunch/terminal-bash', TerminalLocal],
      ['@xlaunch/tool-terminal', ToolPty],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as unknown as NonNullable<typeof context.loader.internal>
    await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await context.loader.await()

    const owner = agent(context)
    const signal = new AbortController().signal
    const spawn = await context.tools.execute({
      signal, callId: ToolCallId('spawn'), name: 'terminal_open', arguments: { type: 'shell', name: 'main', cwd: root }, agent: owner,
    })
    expect(resultText(spawn)).toContain('started terminal session pty-1 (main)')

    await context.tools.execute({
      signal, callId: ToolCallId('state'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'export KEEP=loader; cd /' }, agent: owner,
    })
    const read = await context.tools.execute({
      signal, callId: ToolCallId('read'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'printf "cwd=%s keep=%s\\n" "$PWD" "$KEEP"' }, agent: owner,
    })
    expect(resultText(read)).toContain('cwd=/ keep=loader')
    expect(context.terminals.list(owner)).toHaveLength(1)
  }, 15_000)
})
