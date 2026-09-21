// @vitest-environment jsdom
import { Context } from '@xlaunch/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { SlotRegistry } from '@xlaunch/client-ui-renderer/client'
import { apply, inject } from '../src/client/index.ts'
import { OfficialBrandMark, OfficialBrandName, OfficialHeroMark, OfficialHeroName } from '../src/client/Brand.tsx'
import { apply as hostApply } from '../src/index.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

const HOLES = [
  'sidebar.brand.mark',
  'sidebar.brand.name',
  'conversation.hero.brand.mark',
  'conversation.hero.brand.name',
] as const

async function bench(declare = true) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.get('slots') as SlotRegistry
  const declareHoles = () => slots.register({
    name: 'root',
    children: Object.fromEntries(HOLES.map(name => [name, { kind: 'single', scope: 'root' }])),
  } as never, () => null)
  const disposeHoles = declare ? declareHoles() : undefined
  return { ctx, slots, declareHoles, disposeHoles }
}

describe('official browser-brand plugin', () => {
  it('keeps the host Loader entry inert', () => {
    expect(hostApply).not.toThrow()
  })

  it('declares only the slot service it uses', () => {
    expect(inject).toEqual(['slots'])
  })

  it('fills the brand slots in a local build too: the product carries its own name everywhere', async () => {
    vi.stubEnv('XLAUNCH_CLIENT_BUILD_PROFILE', 'local')
    const subject = await bench()
    await subject.ctx.plugin({ inject: [...inject], apply }).await()
    for (const hole of HOLES) expect(subject.slots.entries(hole)).toHaveLength(1)
  })

  it('fills declarations before or after apply and removes every occupant on teardown', async () => {
    vi.stubEnv('XLAUNCH_CLIENT_BUILD_PROFILE', 'official')
    const before = await bench()
    const fiber = before.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)

    before.disposeHoles?.()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)
    before.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)

    await fiber.dispose()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)

    const after = await bench(false)
    await after.ctx.plugin({ inject: [...inject], apply }).await()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(0)
    after.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(1)
  })

  it('draws the mark and the word apart, so no surface carries two Xs', () => {
    // jsdom has no 2D context, so each seat renders its still artwork: the
    // same geometry the canvas takes over.
    const name = render(<OfficialBrandName />)
    const wordmark = name.container.querySelector('svg')
    // The word's own box: the 35 grid cells the live logo reserves for it, by 9.
    expect(wordmark?.getAttribute('viewBox')).toBe('0 0 350 90')
    // Pure geometry: the word carries no text node and no raster asset.
    expect(wordmark?.textContent).toBe('')
    expect(wordmark?.querySelector('image')).toBeNull()
    // One drawing, in the word ink: 70 blocks, as in the brand's logo-agent.svg.
    const paths = [...wordmark?.querySelectorAll('path') ?? []]
    expect(paths).toHaveLength(1)
    expect(paths[0]?.getAttribute('d')?.match(/M/g)).toHaveLength(70)
    // jsdom reports colours as rgb(): #e4ece8, the dark-surface word ink.
    expect(paths[0]?.getAttribute('style')).toContain('rgb(228, 236, 232)')
    name.unmount()

    const mark = render(<OfficialBrandMark size={34} />)
    const svg = () => mark.container.querySelector('svg')
    expect(svg()?.getAttribute('width')).toBe('34')
    expect(svg()?.getAttribute('height')).toBe('34')
    // The block X alone: 38 blocks on an 11 by 11 grid, as in the brand's mark.svg.
    expect(svg()?.getAttribute('viewBox')).toBe('0 0 110 110')
    expect(svg()?.querySelector('path')?.getAttribute('d')?.match(/M/g)).toHaveLength(38)
    // The accent, #45c580 on a dark surface.
    expect(svg()?.querySelector('path')?.getAttribute('style')).toContain('rgb(69, 197, 128)')
    mark.rerender(<OfficialBrandMark size={24} />)
    expect(svg()?.getAttribute('width')).toBe('24')
  })

  it('gives the hero the same two pieces, at the headline scale', () => {
    const heroMark = render(<OfficialHeroMark size={34} />)
    const markSvg = heroMark.container.querySelector('svg')
    expect(markSvg?.getAttribute('viewBox')).toBe('0 0 110 110')
    expect(markSvg?.querySelector('path')?.getAttribute('d')?.match(/M/g)).toHaveLength(38)
    heroMark.unmount()

    const heroName = render(<OfficialHeroName />)
    const nameSvg = heroName.container.querySelector('svg')
    expect(nameSvg?.getAttribute('viewBox')).toBe('0 0 350 90')
    // The hero sets the word at 36 px against its 26 px headline type.
    expect(nameSvg?.getAttribute('height')).toBe('36')
    expect(nameSvg?.querySelectorAll('path')).toHaveLength(1)
  })
})
