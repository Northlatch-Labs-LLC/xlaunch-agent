/** `browser.pane` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'browser.pane'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'view': '浏览器',
  'address': '输入网址',
  'go': '前往',
  'working': '处理中…',
  'close': '关闭',
  'empty': '输入一个网址开始浏览。',
  'emptySession': '输入一个网址开始浏览。Agent 在此会话中打开的页面会自动显示在这里，你与它操作的是同一个页面。',
  'live': '实时',
  'paused': '已暂停',
}

/** English dictionary. */
export const en: Record<keyof typeof zh, string> = {
  'view': 'Browser',
  'address': 'Enter a URL',
  'go': 'Go',
  'working': 'Working…',
  'close': 'Close',
  'empty': 'Enter a URL to start.',
  'emptySession': 'Enter a URL to start. A page the agent opens in this session appears here on its own, and you both drive the same one.',
  'live': 'Live',
  'paused': 'Paused',
}

/** Key union of this plugin's dictionaries. */
export type BrowserPaneKey = keyof typeof zh
