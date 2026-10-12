// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ThemeSnapshot } from '@xlaunch/client-ui-theme/client'
import { DARK_ATTRIBUTE, ThemePresenter } from '@xlaunch/client-ui-layout/src/client/theme-presenter.ts'

const LIGHT_THEME_COLOR = 'rgb(255, 255, 255)'
const DARK_THEME_COLOR = 'rgb(21, 21, 23)'

function snapshot(colorScheme: 'light' | 'dark', tokens: Record<string, string> = {}, fontSize = 14): ThemeSnapshot {
  // The presenter must key off colorScheme, not the id — keep them distinct.
  const active = { id: `${colorScheme}-test`, colorScheme, tokens }
  return { preference: colorScheme, fontSize, active, themes: [active], revision: 1 }
}

function clearThemePresentation(): void {
  document.head.querySelectorAll('meta[name="theme-color"], style[data-theme-presenter-test]').forEach((node) => { node.remove() })
}

function themeColorMeta(): HTMLMetaElement | null {
  return document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
}

beforeEach(() => {
  clearThemePresentation()
  document.documentElement.style.removeProperty('color-scheme')
  document.body.removeAttribute(DARK_ATTRIBUTE)
  document.body.removeAttribute('style')
  const style = document.createElement('style')
  style.dataset.themePresenterTest = ''
  style.textContent = `
    body { background-color: ${LIGHT_THEME_COLOR}; }
    body[${DARK_ATTRIBUTE}] { background-color: ${DARK_THEME_COLOR}; }
  `
  document.head.append(style)
})

afterEach(clearThemePresentation)

describe('ThemePresenter', () => {
  it('light scheme sets root color-scheme and leaves the dark attribute absent', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('light'))
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(false)
    expect(themeColorMeta()?.content).toBe(LIGHT_THEME_COLOR)
  })

  it('dark scheme sets root color-scheme, the attribute, and metadata; switching to light updates one node', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('dark'))
    const meta = themeColorMeta()
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(true)
    expect(meta?.content).toBe(DARK_THEME_COLOR)
    presenter.apply(snapshot('light'))
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(false)
    expect(themeColorMeta()).toBe(meta)
    expect(meta?.content).toBe(LIGHT_THEME_COLOR)
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
  })

  it('applies tokens as inline variables and clears the previous set on theme change', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('dark', { '--xl-alias-bg': '#111', '--xl-alias-fg': '#eee' }))
    expect(document.body.style.getPropertyValue('--xl-alias-bg')).toBe('#111')
    expect(document.body.style.getPropertyValue('--xl-alias-fg')).toBe('#eee')
    presenter.apply(snapshot('light', { '--xl-alias-bg': '#fff' }))
    expect(document.body.style.getPropertyValue('--xl-alias-bg')).toBe('#fff')
    // The old theme's extra variable is gone, not merged.
    expect(document.body.style.getPropertyValue('--xl-alias-fg')).toBe('')
  })

  it('publishes the content font size and follows changes', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('light'))
    expect(document.body.style.getPropertyValue('--xlaunch-content-font-size')).toBe('14px')
    presenter.apply(snapshot('light', {}, 17))
    expect(document.body.style.getPropertyValue('--xlaunch-content-font-size')).toBe('17px')
  })

  it('dispose removes color-scheme, the attribute, the font-size axis, and every applied variable, sparing foreign inline styles', () => {
    document.body.style.setProperty('--foreign', 'kept')
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('dark', { '--xl-alias-bg': '#111' }))
    const meta = themeColorMeta()
    presenter.dispose()
    expect(document.documentElement.style.colorScheme).toBe('')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(false)
    expect(document.body.style.getPropertyValue('--xl-alias-bg')).toBe('')
    expect(document.body.style.getPropertyValue('--xlaunch-content-font-size')).toBe('')
    expect(document.body.style.getPropertyValue('--foreign')).toBe('kept')
    expect(meta?.isConnected).toBe(false)
  })

  it('attaching replaces the document\'s static fallbacks with the one owned meta, and teardown hands the slot back', () => {
    // index.html ships two media-scoped theme-color fallbacks for the first
    // paint; the presenter's live meta is the color authority once it runs.
    const statics = ['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)'].map((media) => {
      const meta = document.createElement('meta')
      meta.name = 'theme-color'
      meta.media = media
      document.head.append(meta)
      return meta
    })
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('light'))
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
    expect(statics.every(meta => !meta.isConnected)).toBe(true)
    presenter.dispose()
    // The fallbacks are the document's own metadata, not presenter state:
    // teardown restores them rather than leaving the slot empty.
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2)
    expect(statics.every(meta => meta.isConnected)).toBe(true)
    // A second ownership cycle replaces them again.
    presenter.apply(snapshot('dark'))
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
    expect(statics.every(meta => !meta.isConnected)).toBe(true)
    presenter.dispose()
    expect(statics.every(meta => meta.isConnected)).toBe(true)
  })
})
