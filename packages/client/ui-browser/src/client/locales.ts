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
  'empty': '输入一个网址开始浏览。Agent 与你操作的是同一个页面。',
}

/** English dictionary. */
export const en: Record<keyof typeof zh, string> = {
  'view': 'Browser',
  'address': 'Enter a URL',
  'go': 'Go',
  'working': 'Working…',
  'close': 'Close',
  'empty': 'Enter a URL to start. The agent drives the same page you do.',
}

/** Key union of this plugin's dictionaries. */
export type BrowserPaneKey = keyof typeof zh
