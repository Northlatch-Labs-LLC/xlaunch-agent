import { describe, expect, it } from 'vitest'
import { renderForModel } from '../src/index.ts'

const page = { pageId: 'page-1', url: 'https://example.test/login', title: 'Sign in' }

describe('what the model receives from the browser tool', () => {
  it('carries every control with the ref a later click names', () => {
    const text = renderForModel('open', {
      ...page,
      text: 'Welcome back',
      truncated: false,
      elementsTruncated: false,
      elements: [
        { ref: 'ref_4', role: 'textbox', name: 'Email', value: 'a@b.c', inView: true },
        { ref: 'ref_9', role: 'button', name: 'Sign in', inView: true },
      ],
    })
    expect(text).toContain('pageId page-1')
    expect(text).toContain('[ref_4] textbox  Email = "a@b.c"')
    expect(text).toContain('[ref_9] button  Sign in')
    expect(text).toContain('Welcome back')
  })

  it('marks a control the model cannot see yet, and an unnamed one', () => {
    const text = renderForModel('read', {
      ...page,
      text: '',
      truncated: false,
      elementsTruncated: false,
      elements: [{ ref: 'ref_30', role: 'a', name: '', inView: false }],
    })
    expect(text).toContain('[ref_30] a  (no name)  (below the fold)')
  })

  it('says when the table or the text was cut, so a short read is never taken for the whole page', () => {
    const text = renderForModel('read', { ...page, text: 'x', truncated: true, elementsTruncated: true, elements: [] })
    expect(text).toContain('(none)')
    expect(text).toContain('more controls exist')
    expect(text).toContain('text cut at the cap')
  })

  it('lists open pages, and says so plainly when there are none', () => {
    expect(renderForModel('pages', { pages: [] })).toContain('No pages are open')
    expect(renderForModel('pages', { pages: [page] })).toContain('page-1  Sign in  https://example.test/login')
  })

  it('never implies the model saw a screenshot', () => {
    expect(renderForModel('screenshot', { ...page, captured: true })).toContain('Use `read` to see the page yourself')
  })
})
