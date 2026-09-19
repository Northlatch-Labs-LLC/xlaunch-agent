/**
 * The workbench panel: a strip of tool buttons over the one tool showing.
 *
 * The panel owns only which tool is selected. Whether the column is open, and
 * how wide, belongs to the layout; the panel reads `visible` from the frame
 * and hands it down so a tool can stop live work while nobody can see it.
 *
 * @module @xlaunch/client-ui-workbench/WorkbenchPanel
 */

import { useEffect, useState } from 'react'
import { IconCloseOutline16, Tooltip } from '@xlaunch/client-ui-primitives'
import type {
  InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime,
} from '@xlaunch/client-ui-slots'
import type { WorkbenchPanelInjected } from './contract.ts'
import { ToolIcon } from './icons.tsx'
import css from './WorkbenchPanel.module.css'

/** localStorage key for the last selected tool id. */
const TOOL_PREF_KEY = 'xlaunch.workbench.tool'

/** Read the last selected tool; storage failures mean no preference. */
function readToolPreference(): string | undefined {
  try {
    return localStorage.getItem(TOOL_PREF_KEY) ?? undefined
  } catch {
    return undefined
  }
}

/** Props composed for the panel. */
export type WorkbenchPanelProps =
  PropsRuntime<'workbench'>
  & PropsRenderSlots<'workbench.tool'>
  & InjectFace<WorkbenchPanelInjected>
  & PropsLocale<'workbench'>

/**
 * Render the workbench.
 * @param props - frame visibility, the tool directory and the render share.
 * @returns the panel.
 */
export function WorkbenchPanel({ visible, close, useWorkbenchTools, renderSlot, t }: WorkbenchPanelProps) {
  const tools = useWorkbenchTools(list => list)
  const [preferred, setPreferred] = useState(readToolPreference)
  // A remembered tool that is no longer mounted falls back to the first one.
  const active = tools.find(tool => tool.id === preferred) ?? tools[0]

  useEffect(() => {
    if (active === undefined) return
    try { localStorage.setItem(TOOL_PREF_KEY, active.id) } catch { /* preference only */ }
  }, [active])

  return (
    <div className={css['root']}>
      <div className={css['strip']} role="tablist" aria-label={t('tools')}>
        {tools.map(tool => (
          <Tooltip key={tool.id} label={tool.label} side="bottom">
            <button
              type="button"
              role="tab"
              aria-selected={tool.id === active?.id}
              aria-label={tool.label}
              className={css['tool']}
              data-active={tool.id === active?.id || undefined}
              onClick={() => { setPreferred(tool.id) }}
            >
              <ToolIcon id={tool.id} />
            </button>
          </Tooltip>
        ))}
        <span className={css['title']}>{active?.label}</span>
        <Tooltip label={t('close')} side="bottom">
          <button type="button" className={css['tool']} aria-label={t('close')} onClick={close}>
            <IconCloseOutline16 size={16} />
          </button>
        </Tooltip>
      </div>
      <div className={css['body']} role="tabpanel">
        {active === undefined
          ? <p className={css['empty']}>{t('empty')}</p>
          : renderSlot('workbench.tool', { visible }, { only: active.id })}
      </div>
    </div>
  )
}
