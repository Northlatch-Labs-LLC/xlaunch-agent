/** `workbench` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'workbench'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'toggle': '工作台',
  'close': '关闭工作台',
  'tools': '工具',
  'empty': '当前没有可用的工具。',
}

/** English dictionary. */
export const en: Record<keyof typeof zh, string> = {
  'toggle': 'Workbench',
  'close': 'Close workbench',
  'tools': 'Tools',
  'empty': 'No tools are available in this composition.',
}

/** Key union of this plugin's dictionaries. */
export type WorkbenchKey = keyof typeof zh
