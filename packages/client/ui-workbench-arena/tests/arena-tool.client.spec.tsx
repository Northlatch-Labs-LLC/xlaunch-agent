// @vitest-environment jsdom
/**
 * Arena tool component specs: realistic props, asserting user-visible
 * behavior (what renders, what the controls do) without render machinery.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { startMatch, type ArenaMatch } from '@xlaunch/arena/src/index.ts'
import { ArenaTool } from '../src/client/ArenaTool.tsx'
import { en } from '../src/client/locales.ts'

/** The locale seat: the shipped English dictionary. */
const t = (key: keyof typeof en): string => en[key]

/** A never-called runtime share; the tool must not read it for these specs. */
const neverHook = (() => { throw new Error('arena tool must not read runtime hooks in these specs') }) as never

/** Build props with stubbed arena actions. */
function mount(options: {
  snapshot?: { active: boolean; pending: readonly string[]; match: ArenaMatch }
  judge?: (winner: string) => Promise<string>
} = {}) {
  const start = vi.fn(async () => {})
  const state = vi.fn(async () => options.snapshot ?? { active: false, pending: [], match: startMatch('none', 'none') })
  const eliminate = vi.fn(async () => {})
  const judge = options.judge ?? vi.fn(async (winner: string) => `record for ${winner}`)
  const view = render(<ArenaTool
    sessionId={undefined} useSessions={neverHook} useWorkspaces={neverHook}
    start={start} state={state} eliminate={eliminate} judge={judge} t={t}
  />)
  return { start, state, eliminate, judge, ...view }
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
    expect(start).toHaveBeenCalledWith('ship it', 'current')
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
      sessionId={undefined} useSessions={neverHook} useWorkspaces={neverHook}
      start={vi.fn(async () => {})} state={state}
      eliminate={vi.fn(async () => {})} judge={(winner) => { judged = true; return judge(winner) }} t={t}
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
})
