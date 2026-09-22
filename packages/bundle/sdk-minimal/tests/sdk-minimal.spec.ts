/** The standalone SDK-minimal bundle's complete declared Cordis tree. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { entryListSchema } from '@xlaunch/cordis-plugin-include'

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

describe('xlaunch-sdk-minimal bundle', () => {
  it('declares one standalone allowlisted tree with every row dependency', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      xlaunch?: { bundle?: { patch?: string } }
    }
    expect(manifest.xlaunch?.bundle?.patch).toBe('./cordis.patch.yml')
    const patches = yaml.load(
      readFileSync(resolve(root, manifest.xlaunch!.bundle!.patch!), 'utf8'),
      { schema: entryListSchema },
    ) as Array<{ insert?: Array<{ id?: string; inject?: string[]; name?: string; config?: Record<string, unknown>; disabled?: unknown }> }>
    expect(patches).toHaveLength(1)
    const rows = patches[0]?.insert ?? []
    expect(rows.map(row => [row.id, row.name])).toEqual([
      ['sdk-app-startup', '@xlaunch/sdk-app'],
      ['sdk-jsonrpc-server', '@xlaunch/sdk-jsonrpc-server'],
      ['llm-gateway', '@xlaunch/llm-gateway'],
      ['sandbox', '@xlaunch/sandbox-local'],
      ['session-projection', '@xlaunch/session-projection'],
      ['sandbox-policy', '@xlaunch/sandbox-policy'],
      ['subprocess', '@xlaunch/subprocess-local'],
      ['pty', '@xlaunch/terminal'],
      ['terminal-bash', '@xlaunch/terminal-bash'],
      ['terminal-pwsh', '@xlaunch/terminal-bash'],
      ['fs-local', '@xlaunch/fs-local'],
      ['timer', '@xlaunch/cordis-plugin-timer'],
      ['llm', '@xlaunch/llm'],
      ['session', '@xlaunch/session'],
      ['session-title', '@xlaunch/session-title'],
      ['system-prompt', '@xlaunch/system-prompt'],
      ['tools', '@xlaunch/tools'],
      ['agent', '@xlaunch/agent'],
      ['llm-retry', '@xlaunch/llm-retry'],
      ['jobs', '@xlaunch/jobs-local'],
      ['invariants', '@xlaunch/invariants'],
      ['session-invariant', '@xlaunch/session/invariant'],
      ['agent-invariant', '@xlaunch/agent/invariant'],
      ['scope-invariant', '@xlaunch/scope/invariant'],
      ['agent-loop-invariant', '@xlaunch/agent-loop/invariant'],
      ['agent-loop', '@xlaunch/agent-loop'],
      ['persistent-bash', '@xlaunch/tool-bash-persistent'],
      ['persistent-pwsh', '@xlaunch/tool-pwsh-persistent'],
      ['str-replace-editor', '@xlaunch/tool-str-replace-editor'],
      ['sessions', '@xlaunch/session-persistence-jsonl'],
    ])
    expect(rows.find(row => row.id === 'sdk-app-startup')?.config).toEqual({ profile: 'sdk-minimal' })
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')).toMatchObject({
      inject: ['sdkAppStartup', 'loader'],
      config: { maxTokensAsSuccess: false },
    })
    expect(rows.find(row => row.id === 'llm-gateway')?.config).toEqual({
      displayName: 'Xlaunch Gateway',
      apiKeyEnv: 'XLAUNCH_API_KEY',
      baseURL: { __jsExpr: "process.env.XLAUNCH_GATEWAY_URL ?? 'https://gateway.xlaunch.work/v1'" },
      // The one profile this bundle ships, stated in full: a row naming fewer
      // fields than the model needs reaches the adapter as a model it cannot
      // size a request for.
      models: [{
        id: 'auto',
        name: 'Auto',
        contextWindow: { __jsExpr: 'Number(process.env.XLAUNCH_CONTEXT_WINDOW ?? 128000)' },
        maxTokens: 8192,
        input: ['text', 'image'],
      }],
    })
    expect(rows.find(row => row.id === 'system-prompt')?.config).toEqual({
      includeHarnessIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: { __jsExpr: "process.env.XLAUNCH_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'" },
    })
    expect(rows.find(row => row.id === 'agent-loop')?.config).toEqual({ agents: [] })
    expect(rows.find(row => row.id === 'terminal-bash')).toMatchObject({
      disabled: { __jsExpr: "process.platform === 'win32'" },
    })
    expect(rows.find(row => row.id === 'terminal-pwsh')).toMatchObject({
      disabled: { __jsExpr: "process.platform !== 'win32'" },
      config: { shellDialect: 'pwsh', timeoutMs: 300000 },
    })
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual(
      [...new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))].sort(),
    )
  })
})
