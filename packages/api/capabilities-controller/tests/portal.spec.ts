/**
 * The customer portal address, as the sidebar's Add credits row depends on it.
 *
 * The row renders only while an address is served, so an address that resolves
 * to nothing removes a paying customer's way to add funds without any error
 * anywhere. These pin the three layers and their order.
 */

import { Context } from '@xlaunch/cordis'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  assertServiceablePortal, PORTAL_SETTINGS_NAMESPACE, PORTAL_URL_ENV, PortalSettingsService,
} from '../src/portal.ts'

/** What `installSection` was handed, per namespace. */
type Installed = Record<string, unknown>

/**
 * Mount the service over a settings service that records what it installs.
 * @param config - the composition's entry.
 * @returns the entry installed under the `portal` namespace.
 */
async function install(config?: { url?: string }): Promise<{ url: string } | undefined> {
  const installed: Installed = {}
  const ctx = new Context()
  ctx.provide('settings', {
    installSection: (_ctx: unknown, namespace: string, _schema: unknown, entry: unknown) => {
      installed[namespace] = entry
    },
  } as never)
  const fiber = ctx.plugin(PortalSettingsService, config)
  await fiber.await()
  // The section is installed from the service's own `inject` callback, which
  // settles on its own fiber after the plugin's.
  await Promise.resolve()
  return installed[PORTAL_SETTINGS_NAMESPACE] as { url: string } | undefined
}

/**
 * Set or clear the deployment's own address.
 * @param value - the address, or undefined to leave the variable unset.
 */
function setPortalEnv(value: string | undefined): void {
  // Assigning undefined would store the string "undefined", which the service
  // would then read as an address: the variable has to be removed outright.
  if (value === undefined) Reflect.deleteProperty(process.env, PORTAL_URL_ENV)
  else process.env[PORTAL_URL_ENV] = value
}

const original = process.env[PORTAL_URL_ENV]

beforeEach(() => { setPortalEnv(undefined) })
afterEach(() => { setPortalEnv(original) })

describe('customer portal address', () => {
  it('serves the address the composition names', async () => {
    expect(await install({ url: 'https://agent.xlaunch.work/account' }))
      .toEqual({ url: 'https://agent.xlaunch.work/account' })
  })

  it('serves none when neither the composition nor the environment names one', async () => {
    expect(await install()).toEqual({ url: '' })
    expect(await install({ url: '   ' })).toEqual({ url: '' })
  })

  it('lets a deployment override the composition, including back to none', async () => {
    setPortalEnv('https://portal.example.test/billing')
    expect(await install({ url: 'https://agent.xlaunch.work/account' }))
      .toEqual({ url: 'https://portal.example.test/billing' })
    setPortalEnv('')
    expect(await install({ url: 'https://agent.xlaunch.work/account' })).toEqual({ url: '' })
  })

  it('refuses an address a browser could not open as a link', () => {
    expect(() => { assertServiceablePortal({ url: '' }) }).not.toThrow()
    expect(() => { assertServiceablePortal({ url: 'https://agent.xlaunch.work/account' }) }).not.toThrow()
    expect(() => { assertServiceablePortal({ url: '/account' }) }).toThrow(TypeError)
    expect(() => { assertServiceablePortal({ url: 'javascript:alert(1)' }) }).toThrow(TypeError)
  })
})

describe('the bundle this product ships', () => {
  it('names a portal, so Add credits is offered', async () => {
    const { readFile } = await import('node:fs/promises')
    const patch = await readFile(
      new URL('../../../bundle/web-app/cordis.patch.yml', import.meta.url),
      'utf8',
    )
    // Read from the composition itself: a default that drifts out of the
    // bundle takes the row off the sidebar and nothing else reports it.
    const named = /portalUrl:\s*'([^']+)'/.exec(patch)?.[1]
    expect(named).toBeDefined()
    expect(() => { assertServiceablePortal({ url: named ?? '' }) }).not.toThrow()
    expect(new URL(named ?? '').protocol).toBe('https:')
  })
})
