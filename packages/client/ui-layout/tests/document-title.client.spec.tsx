// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { DocumentTitle } from '../src/client/DocumentTitle.tsx'

afterEach(() => {
  cleanup()
  document.title = ''
  vi.unstubAllEnvs()
})

describe('DocumentTitle', () => {
  it('projects a durable title and restores the product title', () => {
    vi.stubEnv('XLAUNCH_CLIENT_TITLE', 'Xlaunch')
    document.title = 'stale title'
    const mounted = render(<DocumentTitle productTitle="Xlaunch" />)
    expect(document.title).toBe('Xlaunch')
    mounted.rerender(<DocumentTitle title="First title" productTitle="Xlaunch" />)
    expect(document.title).toBe('First title — Xlaunch')
    mounted.rerender(<DocumentTitle title="Revised title" productTitle="Xlaunch" />)
    expect(document.title).toBe('Revised title — Xlaunch')
    mounted.rerender(<DocumentTitle productTitle="Xlaunch" />)
    expect(document.title).toBe('Xlaunch')
    mounted.unmount()
    expect(document.title).toBe('Xlaunch')
  })

  it('uses the generic title when the build provides no title', () => {
    vi.stubEnv('XLAUNCH_CLIENT_TITLE', '')
    delete process.env.XLAUNCH_CLIENT_TITLE
    const mounted = render(<DocumentTitle title="First title" productTitle="XLAUNCH Local Build" />)
    expect(document.title).toBe('First title — XLAUNCH Local Build')
    mounted.unmount()
    expect(document.title).toBe('XLAUNCH Local Build')
  })
})
