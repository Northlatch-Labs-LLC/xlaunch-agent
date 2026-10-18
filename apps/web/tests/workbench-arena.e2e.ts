// @vitest-environment jsdom
// The Arena workbench tab, asserted through the assembled built graph: the
// tab button appears in the workbench strip once the ui-workbench-arena
// bundle joins the composition, and opening it shows the brief form. The
// match lifecycle itself is owned by the per-package suites (model 8/8,
// controller 5/5, tool 5/5); this smoke proves the assembled boot graph
// carries the plugin end to end.
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { installAssembledBootEnv, mountAssembledApp } from './assembled-boot.ts'

installAssembledBootEnv()

it('boots the assembled graph with the Arena workbench tab present', async () => {
  mountAssembledApp()
  // The sessions tree proves the graph assembled at all (shared scaffolding
  // contract with built-boot.expected).
  await screen.findByRole('tree', { name: 'Sessions' }, { timeout: 10_000 })
  // The workbench strip lists every registered tool by its localized label;
  // the Arena plugin contributes 'Arena' in the default locale.
  const tab = await screen.findByRole('button', { name: 'Arena' }, { timeout: 10_000 })
  expect(tab).toBeTruthy()
  // Opening the tab shows the tool's brief form surface.
  tab.click()
  await screen.findByText(/Subagent personas compete on a brief/u, {}, { timeout: 5_000 })
}, 60_000)
