import { Context } from '@xlaunch/cordis'
import type { Agent } from '@xlaunch/agent'
import AgentLoop from '@xlaunch/agent-loop'
import { mountAgentLoopTestDependencies } from '@xlaunch/agent-loop-testkit'
import { LocalBashExecutor } from '@xlaunch/bash-local'
import * as BashEnvPlugin from '@xlaunch/shell-env'
import LocalSubprocessRuntime from '@xlaunch/subprocess-local'
import * as ToolBash from '@xlaunch/tool-bash'
import * as LlmGateway from '@xlaunch/llm-gateway'
import SubagentRuntime from '@xlaunch/subagent'
import * as Spawn from '../src/index.ts'
import * as ToolSubagent from '@xlaunch/tool-subagent'

/**
 * Shared harness for the spawn-backend e2e: the full real stack (gateway
 * adapter on the `xlaunch` route + real bash tool + the subagent tool bound to the spawn backend), so
 * a real parent agent can delegate to a real in-process child that does real
 * work (writes a file). Lives outside the *.e2e.ts pattern so importing it never
 * re-registers another file's tests.
 */
export async function spawnHarness(workdir: string): Promise<Context> {
  const ctx = new Context()
  // This harness installs only the global default persona, so both parent and
  // spawned children render it. It stays neutral for both roles; the
  // delegation nudge lives in the e2e's user prompt and the subagent tool's
  // own description.
  await mountAgentLoopTestDependencies(ctx, {
    systemPrompt: { personaPrefix: 'You are a coding agent. Report only when the requested work is done.' },
  })
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(LlmGateway, {
        apiKeyEnv: 'XLAUNCH_API_KEY',
        baseURL: process.env.XLAUNCH_GATEWAY_URL ?? 'http://127.0.0.1:3001/v1',
        models: [{ id: 'auto' }, { id: 'fusion' }],
      })
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(BashEnvPlugin)
  await ctx.plugin(LocalBashExecutor, { cwd: workdir, timeoutMs: 30_000 })
  await ctx.plugin(ToolBash)
  await ctx.plugin(SubagentRuntime)
  await ctx.plugin(Spawn, { providerName: 'spawn' })
  // The model-facing subagent tool, bound to the spawn backend.
  await ctx.plugin(ToolSubagent, { provider: 'spawn' })
  return ctx
}

export function waitForIdle(ctx: Context, agent: Agent): Promise<void> {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        dispose()
        resolve()
      }
    })
  })
}
