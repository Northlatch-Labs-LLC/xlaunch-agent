// @vitest-environment jsdom
/**
 * Arena tool component specs: realistic props, asserting user-visible
 * behavior (what renders, what the controls do) without render machinery.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { startMatch, type ArenaMatch } from '@xlaunch/arena/src/index.ts'
import type { TranslateNS } from '@xlaunch/client-ui-slots'
import { ArenaTool } from '../src/client/ArenaTool.tsx'
import { en } from '../src/client/locales.ts'
// Type-only: the 'workbench.tool' slot contract so the spec's props carry
// the session-maybe runtime share the renderer would compose, and the
// plugin's own locale-namespace registration so PropsLocale composes.
import type {} from '@xlaunch/client-ui-workbench/client'
import '../src/client/index.ts'

/** The locale seat: the shipped English dictionary under the composed type, with {param} substitution. */
const t = (key: TranslateNS<'workbench.arena'> extends (k: infer K) => string ? K : never, params?: Record<string, unknown>): string => {
  const template = (en as Record<string, string>)[key] ?? key
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/gu, (name: string, field: string) => { const v = params[field]; return typeof v === 'string' || typeof v === 'number' ? String(v) : name })
}

/** A never-called runtime share; the tool must not read it for these specs. */
const neverHook = (() => { throw new Error('arena tool must not read runtime hooks in these specs') }) as never

/** Build props with stubbed arena actions. */
function mount(options: {
  snapshot?: { active: boolean; pending: readonly string[]; match: ArenaMatch | null; failure?: string }
  judge?: (winner: string) => Promise<string>
} = {}) {
  const start = vi.fn(async () => {})
  const state = vi.fn(async (): Promise<{
    active: boolean
    pending: readonly string[]
    match: ArenaMatch | null
    failure?: string
  }> => options.snapshot ?? { active: false, pending: [], match: null })
  const eliminate = vi.fn(async () => {})
  const judge = options.judge ?? vi.fn(async (winner: string) => `record for ${winner}`)
  const stop = vi.fn(async () => {})
  const view = render(<ArenaTool
    sessionId={'current' as never} useSessions={neverHook} useWorkspaces={neverHook} visible
    useSession={neverHook} useProjection={neverHook} useConversation={neverHook}
    useInput={neverHook} inputActions={neverHook} useSessionPendingInteraction={neverHook}
    start={start} state={state} eliminate={eliminate} judge={judge} stop={stop} t={t}
  />)
  return { start, state, eliminate, judge, stop, ...view }
}

afterEach(() => { cleanup() })

describe('the Arena workbench tool', () => {
  it('renders the brief form when no match is active', async () => {
    mount()
    expect(await screen.findByText(t('intro'))).toBeTruthy()
    const brief = screen.getByLabelText(t('brief.label'))
    expect(brief).toBeTruthy()
    // The start control stays disabled until the brief has text.
    const button = screen.getByRole('button', { name: t('start') })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.change(brief, { target: { value: 'ship beta.5' } })
    expect(button.hasAttribute('disabled')).toBe(false)
  })

  it('starts a match with the trimmed brief on click', async () => {
    const { start } = mount()
    fireEvent.change(screen.getByLabelText(t('brief.label')), { target: { value: '  ship it  ' } })
    fireEvent.click(screen.getByRole('button', { name: t('start') }))
    expect(start).toHaveBeenCalledWith('ship it', 'current', undefined)
  })

  it('renders the roster cards with the latest submission while a match runs', async () => {
    const match = startMatch('m', 'brief')
    const angles = {
      phase: 'angles' as const,
      submissions: match.roster.map(c => ({ competitor: c.id, text: `${c.label} angle text` })),
    }
    mount({ snapshot: { active: true, pending: ['budget'], match: { ...match, rounds: [angles] } } })
    expect(await screen.findByText('Contrarian')).toBeTruthy()
    expect(screen.getByText('Contrarian angle text')).toBeTruthy()
    expect(screen.getByText(t('pending'))).toBeTruthy()
    // Every live competitor offers removal.
    expect(screen.getAllByRole('button', { name: t('eliminate') })).toHaveLength(5)
  })

  it('judges at the final round and shows the record', async () => {
    let match = startMatch('m', 'brief')
    for (const phase of ['angles', 'critique', 'final'] as const) {
      const submissions = match.roster
        .filter(c => match.eliminated[c.id] === undefined)
        .map(c => ({ competitor: c.id, text: `${phase} text from ${c.id}` }))
      // Final folds rest; fold angles/critique with the pure model.
      if (phase === 'final') {
        match = { ...match, rounds: [...match.rounds, { phase, submissions }], phase: 'final' }
        break
      }
      const { advance } = await import('@xlaunch/arena/src/index.ts')
      const folded = advance(match, { phase, submissions })
      if (typeof folded !== 'string') match = folded
    }
    const judge = vi.fn(async (winner: string) => `# judged ${winner}`)
    // After judging, the controller clears the match: state flips inactive.
    let judged = false
    const state = vi.fn(async () => (judged
      ? { active: false, pending: [], match }
      : { active: true, pending: [], match }))
    render(<ArenaTool
      visible sessionId={undefined} useSessions={neverHook} useWorkspaces={neverHook}
      useSession={neverHook} useProjection={neverHook} useConversation={neverHook}
      useInput={neverHook} inputActions={neverHook} useSessionPendingInteraction={neverHook}
      start={vi.fn(async () => {})} state={state}
      eliminate={vi.fn(async () => {})} judge={(winner) => { judged = true; return judge(winner) }} stop={vi.fn(async () => {})} t={t}
    />)
    const judgeButtons = await screen.findAllByRole('button', { name: t('judge') })
    expect(judgeButtons).toHaveLength(5)
    fireEvent.click(judgeButtons[1] as HTMLElement)
    await waitFor(() => { expect(judge).toHaveBeenCalledWith('minimalist') })
    // The record surface appears once judging resolves.
    await waitFor(() => { expect(screen.getByText(/judged minimalist/u)).toBeTruthy() })
  })

  it('eliminate calls through to the remote action', async () => {
    const match = startMatch('m', 'brief')
    const { eliminate } = mount({ snapshot: { active: true, pending: [], match } })
    const buttons = await screen.findAllByRole('button', { name: t('eliminate') })
    fireEvent.click(buttons[2] as HTMLElement)
    await waitFor(() => { expect(eliminate).toHaveBeenCalledWith('maximalist') })
  })

  it('starts with the selected persona subset and all-in sends no personas field', async () => {
    const { start } = mount()
    fireEvent.change(screen.getByLabelText(t('brief.label')), { target: { value: 'ship it' } })
    // Deselect two personas: the start payload names the remaining three.
    fireEvent.click(screen.getByRole('button', { name: t('persona.maximalist') }))
    fireEvent.click(screen.getByRole('button', { name: t('persona.budget') }))
    fireEvent.click(screen.getByRole('button', { name: t('start') }))
    await waitFor(() => {
      expect(start).toHaveBeenCalledWith(
        'ship it',
        'current',
        ['contrarian', 'minimalist', 'risk-first'],
      )
    })
  })

  it('a single selected persona chip cannot be deselected (a match needs one competitor)', async () => {
    const { start } = mount()
    const brief = screen.getByLabelText(t('brief.label'))
    fireEvent.change(brief, { target: { value: 'ship it' } })
    for (const persona of [
      ['maximalist', t('persona.maximalist')],
      ['risk-first', t('persona.risk-first')],
      ['budget', t('persona.budget')],
      ['minimalist', t('persona.minimalist')],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: persona[1] }))
    }
    // Only contrarian remains selected; unselecting it is refused.
    fireEvent.click(screen.getByRole('button', { name: t('persona.contrarian') }))
    expect(screen.getByRole('button', { name: t('persona.contrarian') }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: t('start') }))
    await waitFor(() => {
      expect(start).toHaveBeenCalledWith('ship it', 'current', ['contrarian'])
    })
  })

  it('stop calls through and refreshes', async () => {
    const match = startMatch('m', 'brief')
    const { stop } = mount({ snapshot: { active: true, pending: [], match } })
    fireEvent.click(await screen.findByRole('button', { name: t('stop') }))
    await waitFor(() => { expect(stop).toHaveBeenCalled() })
  })

  it('shows the failure banner when the snapshot carries a failure', async () => {
    mount({ snapshot: { active: false, pending: [], match: null, failure: 'arena: every child failed to spawn' } })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(t('failure.title'))
    expect(alert.textContent).toContain('every child failed to spawn')
  })

  it('shows the per-card stats line and the judge-locked hint before the final', async () => {
    const match = startMatch('m', 'brief')
    const angles = {
      phase: 'angles' as const,
      submissions: match.roster.map(c => ({ competitor: c.id, text: `${c.label} angle text` })),
    }
    mount({ snapshot: { active: true, pending: [], match: { ...match, rounds: [angles] } } })
    // One stats line per card — chars differ per persona, so match on shape.
    const statsLines = await screen.findAllByText(
      (_content, element) => element?.tagName === 'P' && /\d+ rounds · \d+ chars/u.test(element.textContent ?? ''),
    )
    expect(statsLines).toHaveLength(5)
    const hints = await screen.findAllByText(t('state.judge-locked'))
    expect(hints.length).toBe(5)
    // And no judge buttons exist before the final round.
    expect(screen.queryAllByRole('button', { name: t('judge') })).toHaveLength(0)
  })

  it('copies the record through the explicit button, not on focus', async () => {
    const writeText = vi.fn(async () => {})
    Object.assign(navigator, { clipboard: { writeText } })
    let judged = false
    // A match resting at final: judge buttons exist and the pipeline is done.
    let match = startMatch('m', 'brief')
    for (const phase of ['angles', 'critique'] as const) {
      const submissions = match.roster.map(c => ({ competitor: c.id, text: `${phase} text from ${c.id}` }))
      match = { ...match, rounds: [...match.rounds, { phase, submissions }] }
    }
    const finalSubmissions = match.roster.map(c => ({ competitor: c.id, text: `plan text from ${c.id}` }))
    match = { ...match, rounds: [...match.rounds, { phase: 'final', submissions: finalSubmissions }], phase: 'final' }
    const state = vi.fn(async () => (judged
      ? { active: false, pending: [], match: null }
      : { active: true, pending: [], match }))
    const judge = vi.fn(async () => { judged = true; return '# judged record' })
    render(<ArenaTool
      visible sessionId={'current' as never} useSessions={neverHook} useWorkspaces={neverHook}
      useSession={neverHook} useProjection={neverHook} useConversation={neverHook}
      useInput={neverHook} inputActions={neverHook} useSessionPendingInteraction={neverHook}
      start={vi.fn(async () => {})} state={state}
      eliminate={vi.fn(async () => {})} judge={judge} stop={vi.fn(async () => {})} t={t}
    />)
    const judgeButtons = await screen.findAllByRole('button', { name: t('judge') })
    fireEvent.click(judgeButtons[0] as HTMLElement)
    const copy = await screen.findByRole('button', { name: t('record.copy') })
    expect(writeText).not.toHaveBeenCalled()
    fireEvent.focus(screen.getByLabelText(t('record.label')))
    expect(writeText).not.toHaveBeenCalled()
    fireEvent.click(copy)
    await waitFor(() => { expect(writeText).toHaveBeenCalledWith('# judged record') })
    expect(await screen.findByRole('button', { name: t('record.copied') })).toBeTruthy()
  })
})
