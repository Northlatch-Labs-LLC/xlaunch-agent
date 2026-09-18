import { Context } from '@xlaunch/cordis'
import type { Agent } from '@xlaunch/agent'
import AgentLoop from '@xlaunch/agent-loop'
import { mountAgentLoopTestDependencies } from '@xlaunch/agent-loop-testkit'
import LocalFileSystem from '@xlaunch/fs-local'
import * as FsPolicy from '@xlaunch/fs-observation-policy'
import * as ToolFs from '@xlaunch/tool-fs'
import * as LlmGateway from '@xlaunch/llm-gateway'

/** The Xlaunch gateway route the shipped base bundle mounts, overridable for a local gateway. */
const GATEWAY_URL = process.env.XLAUNCH_GATEWAY_URL ?? 'http://127.0.0.1:3001/v1'

/**
 * Build the real fs-tool stack for with-key e2e tests. Agents have no session
 * cwd, so `fsCwd` is their workspace; `persona` configures the deployment prompt.
 * This helper lives outside the e2e glob so imports do not register tests.
 */
export async function fsHarness(fsCwd: string, persona = ''): Promise<Context> {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { systemPrompt: { personaPrefix: persona } })
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(LlmGateway, { apiKeyEnv: 'XLAUNCH_API_KEY', baseURL: GATEWAY_URL, models: [{ id: 'auto' }] })
  await ctx.plugin(LocalFileSystem, { cwd: fsCwd })
  await ctx.plugin(FsPolicy)
  await ctx.plugin(ToolFs)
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
