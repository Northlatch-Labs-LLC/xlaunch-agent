/**
 * Model-facing `browser` tool over `ctx.browser`.
 *
 * ONE tool with an `action` discriminator rather than six named tools. Every
 * tool's schema rides in the system prompt on every request, so six browser
 * tools would be paid for on every call whether the session browses or not.
 * Folded into one action union the whole capability costs roughly what a single
 * ordinary tool costs, and the model still reaches every operation.
 *
 * The page the model drives is the same page the harness pane shows, so a
 * reference the model clicks is the element the operator just saw.
 *
 * @module @xlaunch/tool-browser
 */

import type { Context } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
import type {} from '@xlaunch/browser'
import { BrowserError, PageId } from '@xlaunch/browser'
import { defineTool } from '@xlaunch/tools'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'tool-browser'

/** Services required before the tool can register. */
export const inject = ['tools', 'browser']

/** Default cap on text returned by one `read`. */
export const DEFAULT_MAX_CHARS = 20_000

/** Plugin config. */
export interface Config {
  /** Cap on text returned by one `read` action. */
  maxChars?: number
}

export const Config: z<Config> = z.object({
  maxChars: z.number().step(1).min(1).default(DEFAULT_MAX_CHARS),
})

/** Every operation the single tool exposes. */
const ACTIONS = ['open', 'navigate', 'read', 'click', 'type', 'press', 'screenshot', 'close', 'pages'] as const

/**
 * Register the `browser` tool.
 * @param ctx - the context owning the tools registry and the browser seam.
 * @param config - resolved plugin configuration.
 */
export function apply(ctx: Context, config: Config = {}): void {
  const maxChars = config.maxChars ?? DEFAULT_MAX_CHARS

  ctx.tools.register(defineTool({
    name: 'browser',
    description:
      'Drive a real Chromium browser. `open` a URL, `read` the page as text plus addressable '
      + 'elements, `click`/`type` using a ref from the latest read, `press` a key, `screenshot` '
      + 'the viewport, `pages` to list what is open, `close` when done. Refs go stale whenever the '
      + 'page changes — read again after any click or navigation.',
    parameters: {
      action: {
        type: 'string', required: true, enum: [...ACTIONS],
        description: 'The operation to perform.',
      },
      url: { type: 'string', description: 'Absolute http(s) URL. Required by open and navigate.' },
      pageId: { type: 'string', description: 'Page to drive. Required by every action except open and pages.' },
      ref: { type: 'string', description: 'Element address from the latest read. Required by click and type.' },
      text: { type: 'string', description: 'Text to enter. Required by type.' },
      key: { type: 'string', description: 'Key name such as Enter or Escape. Required by press.' },
    },
    // Every action drives one shared browser context; concurrent calls would
    // race on the same page.
    isConcurrencySafe: () => false,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          pageId: { type: 'string' },
          url: { type: 'string' },
          title: { type: 'string' },
          text: { type: 'string' },
          truncated: { type: 'boolean' },
          captured: { type: 'boolean' },
          closed: { type: 'boolean' },
          elements: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                ref: { type: 'string', required: true },
                role: { type: 'string', required: true },
                name: { type: 'string', required: true },
                value: { type: 'string' },
              },
            },
          },
          pages: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                pageId: { type: 'string', required: true },
                url: { type: 'string', required: true },
                title: { type: 'string', required: true },
              },
            },
          },
        },
      },
      render: (args, value) => [{
        type: 'text',
        text: value.closed === true
          ? 'Closed the page.'
          : value.pages !== undefined
            ? `${value.pages.length} page(s) open.`
            : `${args.action} → ${value.title ?? ''} (${value.url ?? ''})`
              + (value.elements === undefined ? '' : ` · ${value.elements.length} elements`)
              + (value.truncated === true ? ' · text truncated' : ''),
      }],
    },
    async execute(args, exec) {
      const action = args.action
      const owner = String(exec.agent?.id ?? 'default')

      /** Read a required argument, failing with the same voice the seam uses. */
      const need = (field: 'url' | 'pageId' | 'ref' | 'text' | 'key'): string => {
        const value = args[field]
        if (typeof value !== 'string' || value.length === 0) {
          throw new Error(`browser: "${field}" is required for action "${action}"`)
        }
        return value
      }

      /** Flatten a page state to the wire shape; `pageId` is branded on the seam. */
      const state = (value: { pageId: string; url: string; title: string }) => ({
        pageId: String(value.pageId), url: value.url, title: value.title,
      })

      try {
        switch (action) {
          case 'open':
            return state(await ctx.browser.open(owner, need('url')))
          case 'navigate':
            return state(await ctx.browser.navigate(PageId(need('pageId')), need('url')))
          case 'read': {
            const read = await ctx.browser.read(PageId(need('pageId')), maxChars)
            return {
              ...state(read),
              text: read.text,
              truncated: read.truncated,
              elements: read.elements.map(element => ({
                ref: element.ref,
                role: element.role,
                name: element.name,
                ...element.value === undefined ? {} : { value: element.value },
              })),
            }
          }
          case 'click':
            return state(await ctx.browser.click(PageId(need('pageId')), need('ref')))
          case 'type':
            return state(await ctx.browser.type(PageId(need('pageId')), need('ref'), need('text')))
          case 'press':
            return state(await ctx.browser.press(PageId(need('pageId')), need('key')))
          case 'screenshot': {
            // The bytes stay out of the tool result: an inline PNG would blow
            // the context on every capture. The pane shows the frame; the model
            // gets what it is a frame OF.
            const frame = await ctx.browser.frame(PageId(need('pageId')))
            return { ...state(frame), captured: true }
          }
          case 'close':
            await ctx.browser.close(PageId(need('pageId')))
            return { closed: true }
          case 'pages':
            return { pages: (await ctx.browser.pages(owner)).map(state) }
          default:
            throw new Error(`browser: unknown action "${String(action)}"; expected one of ${ACTIONS.join(', ')}`)
        }
      } catch (error: unknown) {
        // A BrowserError already carries a code the model can act on; anything
        // else is reported as-is rather than flattened to a generic failure.
        if (error instanceof BrowserError) {
          throw new Error(`browser: ${error.message} [${error.code}]`)
        }
        throw error
      }
    },
  }))
}
