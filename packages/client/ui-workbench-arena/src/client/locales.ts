/**
 * Locale dictionaries for the Arena workbench tool.
 *
 * @module @xlaunch/client-ui-workbench-arena/locales
 */

/** English copy. */
export const en = {
  'tool': 'Arena',
  'intro': 'Subagent personas compete on a brief: angles, cross-critique, then the exact plan. You judge the winner.',
  'brief.label': 'Brief',
  'brief.placeholder': 'What should the competitors plan?',
  'start': 'Start match',
  'phase.angles': 'Angles',
  'phase.critique': 'Cross-critique',
  'phase.final': 'Final plans',
  'phase.done': 'Judged',
  'state.idle': 'No match running.',
  'state.running': 'Round in flight…',
  'state.waiting': 'Resting at final — judge when ready.',
  'state.judge-locked': 'Judging opens at the final round — the pipeline is still working.',
  'pending': 'working',
  'eliminated': 'eliminated',
  'eliminate': 'Remove',
  'stop': 'Stop match',
  'judge': 'Judge winner',
  'winner': 'Winner',
  'record.label': 'Match record',
  'record.copy': 'Copy record',
  'record.copied': 'Record copied — paste it to the agent or into memory.',
  'error.start': 'The match could not start.',
  'failure.title': 'The match ended without a judge.',
  'state.no-session': 'Open a session first — the match needs a live agent to parent the competitors.',
  'personas.label': 'Competitors',
  'persona.contrarian': 'Contrarian',
  'persona.minimalist': 'Minimalist',
  'persona.maximalist': 'Maximalist',
  'persona.risk-first': 'Risk-first',
  'persona.budget': 'Budget',
  'stats.line': '{rounds} rounds · {chars} chars',
} as const

/** Dictionary key type. */
export type WorkbenchArenaKey = keyof typeof en

/** Chinese copy. */
export const zh: Readonly<Record<WorkbenchArenaKey, string>> = {
  'tool': '竞技场',
  'intro': '子代理角色围绕简报竞争：立场、交叉评审，然后是精确计划。由你裁决胜者。',
  'brief.label': '简报',
  'brief.placeholder': '让参赛者规划什么？',
  'start': '开始比赛',
  'phase.angles': '立场',
  'phase.critique': '交叉评审',
  'phase.final': '最终计划',
  'phase.done': '已裁决',
  'state.idle': '没有进行中的比赛。',
  'state.running': '回合进行中…',
  'state.waiting': '已停在最终轮 — 随时可以裁决。',
  'state.judge-locked': '最终轮结束后才能裁决 — 流水线仍在进行。',
  'pending': '进行中',
  'eliminated': '已淘汰',
  'eliminate': '淘汰',
  'stop': '停止比赛',
  'judge': '裁定胜者',
  'winner': '胜者',
  'record.label': '比赛记录',
  'record.copy': '复制记录',
  'record.copied': '记录已复制 — 可粘贴给代理或存入记忆。',
  'error.start': '比赛无法开始。',
  'failure.title': '比赛在裁决前结束了。',
  'state.no-session': '请先打开一个会话 — 比赛需要一个运行中的代理作为父级。',
  'personas.label': '参赛者',
  'persona.contrarian': '反方',
  'persona.minimalist': '极简',
  'persona.maximalist': '雄心',
  'persona.risk-first': '风险优先',
  'persona.budget': '预算',
  'stats.line': '{rounds} 回合 · {chars} 字符',
}

/** The locale namespace this tool owns. */
export const NS = 'workbench.arena'
