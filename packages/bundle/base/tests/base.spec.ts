/**
 * The bundle's substance is its patch file: the `xlaunch.bundle.patch` manifest
 * field must name a real, parseable patch list.
 */

import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as yaml from 'js-yaml'
import { entryListSchema } from '@xlaunch/cordis-plugin-include'
import { evaluate } from '@xlaunch/cordis-plugin-loader'
import { DEFAULT_BASE_URL } from '@xlaunch/llm-gateway'

describe('xlaunch-base bundle', () => {
  it('declares a parseable patch list through the xlaunch.bundle.patch manifest field', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(
      readFileSync(resolve(root, 'package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>
      xlaunch?: { bundle?: { patch?: string } }
    }
    expect(manifest.xlaunch?.bundle?.patch).toBe('./cordis.patch.yml')
    const parsed = yaml.load(
      readFileSync(resolve(root, manifest.xlaunch!.bundle!.patch!), 'utf8'),
      { schema: entryListSchema },
    )
    expect(Array.isArray(parsed)).toBe(true)
    // The base layer is one insert list over the empty profile root.
    const rows = (parsed as { insert?: { id?: string; name?: string; config?: Record<string, unknown>; disabled?: boolean }[] }[]).flatMap(
      patch => patch.insert ?? [],
    )
    expect(rows.length).toBeGreaterThan(50)
    expect(rows.some(row => row.id === 'agent-loop')).toBe(true)
    // The shipped base mounts no telemetry exporter and only the gateway adapter.
    expect(rows.filter(row => row.id?.startsWith('session-telemetry'))).toHaveLength(0)
    expect(rows.filter(row => row.name?.startsWith('@xlaunch/llm-') && row.name !== '@xlaunch/llm-retry').map(row => row.id)).toEqual(['llm-gateway'])
    // The base names no wire protocol: the adapter speaks exactly one, and its
    // schema default is what the row gets. Naming one here would be a second
    // place for that choice to drift from the protocol list.
    expect(rows.find(row => row.id === 'llm-gateway')?.config).toMatchObject({ apiKeyEnv: 'XLAUNCH_API_KEY' })
    expect(rows.find(row => row.id === 'llm-gateway')?.config).not.toHaveProperty('api')

    // The address a fresh install reaches with nothing configured. It is
    // written twice — here as the composition's fallback and in the adapter as
    // its schema default — so the two are compared rather than trusted: a
    // bundle that falls back somewhere the adapter does not know about is how
    // an agent ends up talking to the wrong gateway with no error anywhere.
    const baseURL = rows.find(row => row.id === 'llm-gateway')?.config?.['baseURL']
    const fallback = /\?\?\s*'([^']+)'/.exec(
      typeof baseURL === 'object' && baseURL !== null && '__jsExpr' in baseURL
        ? String((baseURL).__jsExpr)
        : '',
    )?.[1]
    expect(fallback).toBe(DEFAULT_BASE_URL)
    expect(new URL(DEFAULT_BASE_URL).protocol).toBe('https:')
    expect(rows.find(row => row.id === 'agent-default-model')?.config).toEqual({ provider: 'xlaunch', model: 'auto' })
    expect(rows.find(row => row.id === 'hmr')).toMatchObject({
      disabled: true,
      config: { root: ['.'] },
    })
    expect(rows.find(row => row.id === 'web')?.config).toMatchObject({ fetchProvider: 'http' })
    expect(rows.find(row => row.id === 'web-fetch-http')).toBeDefined()
    expect(rows.find(row => row.id === 'tool-web')?.config).toMatchObject({ fetch: true })
    expect(manifest.dependencies).toHaveProperty('@xlaunch/web-fetch-http')
    // The user's MCP servers mount dormant: the row carries no config of its
    // own, and the settings section it reads is the only place servers come
    // from. sdk-minimal deliberately omits this row (its README records why).
    expect(rows.find(row => row.id === 'mcp-servers')).toMatchObject({ name: '@xlaunch/mcp-servers' })
    expect(manifest.dependencies).toHaveProperty('@xlaunch/mcp-servers')
  })

  it('gates each shell stack by platform with a symmetric disabled expression', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const parsed = yaml.load(
      readFileSync(resolve(root, 'cordis.patch.yml'), 'utf8'),
      { schema: entryListSchema },
    )
    if (!Array.isArray(parsed)) throw new TypeError('base patch must parse to a patch list')
    const rows = parsed.flatMap((patch): Record<string, unknown>[] =>
      typeof patch === 'object' && patch !== null
        ? (patch as { insert?: Record<string, unknown>[] }).insert ?? []
        : [],
    )
    // Symmetric gating: each stack's executor and tool rows carry the same
    // platform fact, inverted between the bash and pwsh twins, so exactly one
    // shell stack mounts per host. Evaluate with a platform-scoped context
    // (the `with` scope shadows the global `process`) so both outcomes pin on
    // every host.
    for (const [id, win32, linux] of [
      ['bash-sandbox', true, false],
      ['tool-bash', true, false],
      ['pwsh-sandbox', false, true],
      ['tool-pwsh', false, true],
    ] as const) {
      const row = rows.find(candidate => candidate.id === id)
      if (row === undefined) throw new Error(`base patch must mount ${id}`)
      const expression = (row.disabled as { __jsExpr?: string } | undefined)?.__jsExpr
      if (expression === undefined) throw new Error(`${id} must gate on a !!js disabled expression`)
      expect(Boolean(evaluate({ process: { platform: 'win32' } }, expression)), `${id} on win32`).toBe(win32)
      expect(Boolean(evaluate({ process: { platform: 'linux' } }, expression)), `${id} on linux`).toBe(linux)
    }
    // The platform layer folded into these rows: no separate patch file ships.
    expect(existsSync(resolve(root, 'windows.cordis.patch.yml'))).toBe(false)
  })
})
