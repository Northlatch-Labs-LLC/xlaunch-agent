// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as brand from '@xlaunch/client-ui-brand-official/src/client/lockup.ts'
import * as boot from '../src/boot-lockup.ts'

describe('boot lockup', () => {
  it('carries the brand grid unchanged', () => {
    expect(boot.CELL).toBe(brand.CELL)
    expect(boot.BLOCK).toBe(brand.BLOCK)
    expect(boot.INSET).toBe(brand.INSET)
    expect(boot.LOCKUP_X_ROWS).toEqual(brand.LOCKUP_X_ROWS)
    expect(boot.LOCKUP_WORD_ROWS).toEqual(brand.LOCKUP_WORD_ROWS)
    expect(boot.LOCKUP_WORD_COLUMN).toBe(brand.LOCKUP_WORD_COLUMN)
    expect(boot.LOCKUP_BOX).toEqual(brand.LOCKUP_BOX)
    expect(boot.blocks(boot.LOCKUP_WORD_ROWS, boot.LOCKUP_WORD_COLUMN)).toBe(brand.blocks(brand.LOCKUP_WORD_ROWS, brand.LOCKUP_WORD_COLUMN))
  })

  it('colours the X with the brand accent on both surfaces', () => {
    const css = readFileSync(resolve(process.cwd(), 'packages/client/web/src/boot-page.module.css'), 'utf8')
    const match = /light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/.exec(brand.BRAND_INK.accent)
    expect(match).not.toBeNull()
    const [, light, dark] = match as RegExpExecArray
    expect(css).toContain(`--xlaunch-boot-accent: ${light};`)
    expect(css).toContain(`--xlaunch-boot-accent: ${dark};`)
  })

  it('draws the labelled lockup with both paths', () => {
    const svg = boot.lockupSvg('mark', { x: 'x', word: 'word' })
    expect(svg.getAttribute('aria-label')).toBe('Xlaunch agent')
    expect(svg.getAttribute('viewBox')).toBe('0 0 400 90')
    expect(svg.querySelectorAll('path')).toHaveLength(2)
    expect(svg.querySelector('path.word')?.getAttribute('d')).toBe(boot.blocks(boot.LOCKUP_WORD_ROWS, boot.LOCKUP_WORD_COLUMN))
  })
})
