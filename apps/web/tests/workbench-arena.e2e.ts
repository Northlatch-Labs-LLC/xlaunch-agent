// @vitest-environment jsdom
// The Arena workbench tool, asserted through the assembled built graph: the
// tool's tab appears in the workbench strip once the ui-workbench-arena
// bundle joins the composition, and selecting it shows the brief form. The
// match lifecycle itself is owned by the per-package suites (model 8/8,
// controller 5/5, tool 5/5); this smoke proves the assembled boot graph
// carries the plugin end to end.
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { installAssembledBootEnv, mountAssembledApp } from './assembled-boot.ts'

installAssembledBootEnv()

it('boots the assembled graph with the Arena workbench tool present', async () => {
  mountAssembledApp()
  // The sessions tree proves the graph assembled at all (shared scaffolding
  // contract with built-boot.expected).
  await screen.findByRole('tree', { name: 'Sessions' }, { timeout: 10_000 })
  // The workbench opens from its edge toggle, then the strip lists every
  // registered tool as a tab; the Arena plugin contributes one.
  const toggle = await screen.findByRole('button', { name: 'Workbench' }, { timeout: 10_000 })
  toggle.click()
  const tab = await screen.findByRole('tab', { name: 'Arena' }, { timeout: 10_000 })
  // Not the default selection: the strip marks every tab explicitly.
  expect(tab.getAttribute('aria-selected')).toBe('false')
  // Selecting the tool shows its brief form surface.
  tab.click()
  await screen.findByText(/Subagent personas compete on a brief/u, {}, { timeout: 5_000 })
}, 60_000)
