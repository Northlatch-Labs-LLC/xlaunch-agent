/** `workbench.files` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'workbench.files'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'tool': '文件',
  'tree': '工作区文件',
  'refresh': '刷新',
  'loading': '加载中…',
  'emptyFolder': '空文件夹',
  'listTruncated': '此文件夹内容过多，仅显示前 2000 项。',
  'readTruncated': '文件大小为 {size}，仅显示前 512 KB。',
  'noWorkspace': '打开一个会话即可浏览其工作区文件。',
  'hint': '选择一个文件查看内容。在对话中点击文件也会在这里打开。',
  'outside': '{path} 不在此会话的工作区内，无法在此显示。',
  'openExternally': '在应用中打开',
}

/** English dictionary. */
export const en: Record<keyof typeof zh, string> = {
  'tool': 'Files',
  'tree': 'Workspace files',
  'refresh': 'Refresh',
  'loading': 'Loading…',
  'emptyFolder': 'Empty folder',
  'listTruncated': 'This folder holds more than the 2,000 entries shown.',
  'readTruncated': 'This file is {size}; the first 512 KB is shown.',
  'noWorkspace': 'Open a session to browse the files of its workspace.',
  'hint': 'Pick a file to read it. A file you click in the conversation opens here too.',
  'outside': '{path} is outside this session\'s workspace, so it cannot be shown here.',
  'openExternally': 'Open in app',
}

/** Key union of this plugin's dictionaries. */
export type WorkbenchFilesKey = keyof typeof zh
