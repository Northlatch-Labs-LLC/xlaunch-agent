/**
 * Browser capability seam (`ctx.browser`): a real Chromium driven on the host,
 * addressed by page id, with input forwarded from either the model or the
 * harness UI.
 *
 * The browser lives on the HOST rather than in the harness page because the
 * harness is served as an ordinary web page: an iframe cannot load a site that
 * sends `X-Frame-Options`, which is most of the web. Driving Chromium here and
 * shipping frames to the pane works in the web profile and the desktop shell
 * alike, and it is the same page the model sees — one browser, two drivers,
 * never a screenshot of one thing and a click on another.
 *
 * Chromium starts lazily on first use, so composing this plugin costs nothing
 * until something actually browses.
 *
 * @module @xlaunch/browser
 */

import { Context, Service } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
// Type-only: the optional ctx.settings merge. The runtime mounts without it.
import type {} from '@xlaunch/settings'
import type { Browser, BrowserContext, Page } from 'playwright'
import {
  BrowserError, PageId,
  type BrowserService, type ElementRef, type PageFrame, type PageLiveFrame, type PageRead, type PageState,
} from './types.ts'

export {
  BrowserError, PageId,
} from './types.ts'
export type {
  BrowserErrorCode, BrowserService, ElementRef, PageFrame, PageLiveFrame, PageRead, PageState,
} from './types.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host-driven browser seam. */
    browser: BrowserRuntime
  }
}

/** What a composition may write. Every field has a default, so a bare row mounts. */
export interface BrowserRuntimeConfigInput {
  /** Run without a visible window. */
  readonly headless?: boolean
  /** Viewport width in CSS pixels. */
  readonly width?: number
  /** Viewport height in CSS pixels. */
  readonly height?: number
  /** Deadline for a navigation to commit a document. */
  readonly navigationTimeoutMs?: number
  /** Deadline for any single interaction. */
  readonly actionTimeoutMs?: number
  /** URL schemes the browser will open. */
  readonly allowedSchemes?: string[]
}

/** Runtime configuration after defaults are applied. */
export interface BrowserRuntimeConfig {
  /** Run without a visible window. A visible window is useful while debugging a flow. */
  readonly headless: boolean
  /** Viewport width in CSS pixels. */
  readonly width: number
  /** Viewport height in CSS pixels. */
  readonly height: number
  /** Deadline for a navigation to commit a document. */
  readonly navigationTimeoutMs: number
  /** Deadline for any single interaction. */
  readonly actionTimeoutMs: number
  /**
   * URL schemes the browser will open. `file:` is absent on purpose: the agent
   * already reads the filesystem through its own policy-checked tools, and a
   * browser that opens `file:` would route around it.
   */
  readonly allowedSchemes: string[]
}

/**
 * JPEG quality for live frames. Text stays legible at 60 and a 1280×800 frame
 * lands near a tenth of its PNG size, which is what makes a refresh loop cheap.
 */
const LIVE_FRAME_QUALITY = 60

/**
 * Most controls one read lists. The table rides in the model's context on
 * every read, so a page with thousands of links must not be able to fill it;
 * a read that hit this reports `elementsTruncated`.
 */
const READ_MAX_ELEMENTS = 250

const DEFAULTS = {
  headless: true,
  width: 1280,
  height: 800,
  navigationTimeoutMs: 30_000,
  actionTimeoutMs: 15_000,
  allowedSchemes: ['http:', 'https:', 'about:'],
} as const

/** Settings namespace holding the user's browser preferences. */
export const BROWSER_SETTINGS_NAMESPACE = 'browser'

/** The configuration facts Chromium fixes at launch; changing one needs a relaunch. */
interface LaunchFacts {
  readonly headless: boolean
  readonly width: number
  readonly height: number
}

/** One open page plus the element map its last read handed out. */
interface OpenPage {
  readonly id: PageId
  readonly owner: string
  readonly page: Page
  /** ref → Playwright selector, rebuilt on every read. */
  refs: Map<string, string>
}

/**
 * The browser service. Registered as `ctx.browser`.
 *
 * Chromium is started on first use and shut down with the plugin. Pages are
 * keyed by owner so one session's browsing never lands in another's window.
 */
export class BrowserRuntime extends Service implements BrowserService {
  static Config: z<BrowserRuntimeConfigInput, BrowserRuntimeConfig> = z.object({
    headless: z.boolean().default(DEFAULTS.headless),
    width: z.number().step(1).min(320).default(DEFAULTS.width),
    height: z.number().step(1).min(240).default(DEFAULTS.height),
    navigationTimeoutMs: z.number().step(1).min(1).default(DEFAULTS.navigationTimeoutMs),
    actionTimeoutMs: z.number().step(1).min(1).default(DEFAULTS.actionTimeoutMs),
    allowedSchemes: z.array(z.string()).default([...DEFAULTS.allowedSchemes]),
  })

  // TypeScript `private`, never `#private`: cordis invokes service methods
  // through a tracker proxy, and a hard-private access on a proxy receiver
  // throws. Ordinary writes fall through the proxy to this one instance, so the
  // Playwright handles stay identical for the life of the runtime.
  private engine: Browser | undefined
  private browserContext: BrowserContext | undefined
  private launching: Promise<BrowserContext> | undefined
  private readonly openPages = new Map<PageId, OpenPage>()
  private nextPage = 1
  /** The authoritative configuration: the settings scope while attached, the composition entry otherwise. */
  private source: () => BrowserRuntimeConfig
  /** What the running Chromium was launched with; undefined while none runs. */
  private launched: LaunchFacts | undefined

  /** @param ctx - host context. @param config - resolved runtime configuration. */
  constructor(ctx: Context, config: BrowserRuntimeConfig) {
    super(ctx, 'browser')
    this.source = () => config
    ctx.inject(['settings'], (settingsCtx) => {
      settingsCtx.settings.installSection(ctx, BROWSER_SETTINGS_NAMESPACE, BrowserRuntime.Config, config, {
        validate: assertServiceableBrowserConfig,
        setSource: (current) => { this.source = current },
        onChange: () => { this.applySettings() },
      })
    })
    // The house teardown idiom: the effect's disposer runs when the plugin's
    // fiber is disposed, which is where Chromium must be closed.
    ctx.effect(() => () => void this.shutdown(), 'browser teardown')
  }

  /** The configuration in force right now. */
  private get settings(): BrowserRuntimeConfig {
    return this.source()
  }

  /**
   * Bring a running Chromium in line with a changed configuration. Deadlines
   * apply to the live context at once. Window mode and viewport are fixed at
   * launch, so they take effect on the next launch: immediately when no page
   * is open, otherwise once the last open page closes.
   */
  private applySettings(): void {
    const context = this.browserContext
    if (context === undefined) return
    context.setDefaultNavigationTimeout(this.settings.navigationTimeoutMs)
    context.setDefaultTimeout(this.settings.actionTimeoutMs)
    if (this.openPages.size === 0 && this.launchIsStale()) void this.shutdown()
  }

  /** Whether the running Chromium was launched with facts the configuration no longer holds. */
  private launchIsStale(): boolean {
    const launched = this.launched
    if (launched === undefined) return false
    const { headless, width, height } = this.settings
    return launched.headless !== headless || launched.width !== width || launched.height !== height
  }

  /** Start Chromium once, and hand every later caller the same context. */
  private async ensure(): Promise<BrowserContext> {
    if (this.browserContext !== undefined && this.openPages.size === 0 && this.launchIsStale()) {
      await this.shutdown()
    }
    if (this.browserContext !== undefined) return this.browserContext
    this.launching ??= (async () => {
      try {
        // Imported here rather than at module load: a deployment that composes
        // this plugin but never browses should not pay the module cost, and a
        // missing browser binary must surface as BROWSER_LAUNCH_FAILED rather
        // than as a plugin that refuses to mount.
        const { chromium } = await import('playwright')
        const { headless, width, height } = this.settings
        const browser = await chromium.launch({ headless })
        const context = await browser.newContext({ viewport: { width, height } })
        context.setDefaultNavigationTimeout(this.settings.navigationTimeoutMs)
        context.setDefaultTimeout(this.settings.actionTimeoutMs)
        this.engine = browser
        this.browserContext = context
        this.launched = { headless, width, height }
        return context
      } catch (error: unknown) {
        this.launching = undefined
        throw new BrowserError(
          `could not start Chromium: ${String(error)}`,
          'BROWSER_LAUNCH_FAILED',
        )
      }
    })()
    return this.launching
  }

  private async shutdown(): Promise<void> {
    const browser = this.engine
    this.openPages.clear()
    this.browserContext = undefined
    this.engine = undefined
    this.launching = undefined
    this.launched = undefined
    if (browser !== undefined) await browser.close().catch(() => {})
  }

  /** Reject a URL the policy does not allow before Chromium ever sees it. */
  private checkUrl(url: string): void {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new BrowserError(`"${url}" is not an absolute URL`, 'BROWSER_URL_BLOCKED')
    }
    if (!this.settings.allowedSchemes.includes(parsed.protocol)) {
      throw new BrowserError(
        `scheme "${parsed.protocol}" is not allowed; permitted: ${this.settings.allowedSchemes.join(', ')}`,
        'BROWSER_URL_BLOCKED',
      )
    }
  }

  private entryOf(pageId: PageId): OpenPage {
    const entry = this.openPages.get(pageId)
    if (entry === undefined || entry.page.isClosed()) {
      this.openPages.delete(pageId)
      throw new BrowserError(`page "${pageId}" is not open`, 'BROWSER_PAGE_NOT_FOUND')
    }
    return entry
  }

  private async stateOf(entry: OpenPage): Promise<PageState> {
    return { pageId: entry.id, url: entry.page.url(), title: await entry.page.title() }
  }

  /** Resolve a ref to a live locator, or say the read is stale. */
  private locatorOf(entry: OpenPage, ref: string) {
    const selector = entry.refs.get(ref)
    if (selector === undefined) {
      throw new BrowserError(
        `element "${ref}" is not from this page's latest read; read the page again`,
        'BROWSER_REF_STALE',
      )
    }
    return entry.page.locator(selector)
  }

  /**
   * Open a new page at `url` and return what it settled on.
   *
   * The page is owned: {@link pages} lists only its owner's pages, so two
   * callers driving the same Chromium never see each other's tabs.
   * @param owner - the caller these pages belong to.
   * @param url - absolute http(s) address, refused otherwise.
   * @returns the page's state once its DOM has committed.
   * @throws {BrowserError} `BROWSER_URL_REFUSED` for an address policy rejects,
   *   `BROWSER_NAVIGATION_TIMEOUT` when navigation never commits.
   */
  async open(owner: string, url: string): Promise<PageState> {
    this.checkUrl(url)
    const context = await this.ensure()
    const page = await context.newPage()
    const id = PageId(`page-${this.nextPage++}`)
    const entry: OpenPage = { id, owner, page, refs: new Map() }
    this.openPages.set(id, entry)
    await this.goto(entry, url)
    return this.stateOf(entry)
  }

  /**
   * Point an already open page at another address.
   *
   * The refs from the last {@link read} are dropped, because the elements they
   * named belong to the document being replaced.
   * @param pageId - an open page.
   * @param url - absolute http(s) address, refused otherwise.
   * @returns the page's state once the new DOM has committed.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`, `BROWSER_URL_REFUSED`, or
   *   `BROWSER_NAVIGATION_TIMEOUT`.
   */
  async navigate(pageId: PageId, url: string): Promise<PageState> {
    this.checkUrl(url)
    const entry = this.entryOf(pageId)
    await this.goto(entry, url)
    return this.stateOf(entry)
  }

  private async goto(entry: OpenPage, url: string): Promise<void> {
    try {
      await entry.page.goto(url, { waitUntil: 'domcontentloaded' })
    } catch (error: unknown) {
      throw new BrowserError(
        `navigation to "${url}" did not commit: ${String(error)}`,
        'BROWSER_NAVIGATION_TIMEOUT',
      )
    }
    entry.refs.clear()
  }

  /**
   * Read the page as it stands: its text, its addressable controls, its
   * address and its title, harvested in one evaluation so they describe the
   * same instant.
   *
   * Each control comes back with a `ref` that {@link click} and {@link type}
   * accept. A ref is only valid until the page changes, and a stale one is
   * refused rather than silently addressing something else.
   * @param pageId - an open page.
   * @param maxChars - ceiling on harvested text; the result says when it was hit.
   * @returns the page's text, its controls, and what was truncated.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
   */
  async read(pageId: PageId, maxChars: number): Promise<PageRead> {
    const entry = this.entryOf(pageId)
    // A read that follows a click may land while the next document is still
    // arriving. Waiting for its DOM costs nothing on a settled page and keeps
    // the read from describing a half-built one. A page that never settles is
    // still read as it stands: a slow third-party script must not blind the agent.
    await entry.page.waitForLoadState('domcontentloaded', { timeout: this.settings.actionTimeoutMs }).catch(() => {})
    // One round trip: the controls, the text, the address and the title are
    // read in a single evaluation, so they describe the same instant of the
    // page. A second call for the title could already see a different page.
    const harvested = await entry.page.evaluate(({ cap, maxElements }: { cap: number; maxElements: number }) => {
      const SELECTOR = 'a,button,input,textarea,select,summary,[role],[onclick],[contenteditable="true"]'
      const viewportHeight = window.innerHeight
      const viewportWidth = window.innerWidth
      const seen: { el: HTMLElement; index: number; inView: boolean; top: number }[] = []
      ;[...document.querySelectorAll(SELECTOR)].forEach((node, index) => {
        const el = node as HTMLElement
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 && rect.height === 0) return
        // A control nobody can see or use is noise in the table and a wasted
        // decision for the model.
        const style = window.getComputedStyle(el)
        if (style.visibility === 'hidden' || style.display === 'none' || style.pointerEvents === 'none') return
        if (el.closest('[aria-hidden="true"],[inert]') !== null) return
        if ((el as HTMLButtonElement).disabled === true) return
        const inView = rect.bottom > 0 && rect.right > 0 && rect.top < viewportHeight && rect.left < viewportWidth
        seen.push({ el, index, inView, top: rect.top })
      })
      // What is on screen comes first, top to bottom; the rest follows in
      // document order. The cap then drops the far end of the page, not the
      // part the reader is looking at.
      seen.sort((left, right) => (
        left.inView === right.inView ? (left.inView ? left.top - right.top : left.index - right.index) : left.inView ? -1 : 1
      ))
      for (const stale of document.querySelectorAll('[data-xlaunch-ref]')) stale.removeAttribute('data-xlaunch-ref')
      const out: { ref: string; role: string; name: string; value?: string; inView: boolean }[] = []
      for (const { el, index, inView } of seen.slice(0, maxElements)) {
        const ref = `ref_${index}`
        el.setAttribute('data-xlaunch-ref', ref)
        const value = (el as HTMLInputElement).value
        const name = (
          el.getAttribute('aria-label')
          ?? el.getAttribute('placeholder')
          ?? el.getAttribute('title')
          ?? el.innerText
          ?? ''
        ).replace(/\s+/g, ' ').trim().slice(0, 120)
        out.push({
          ref,
          role: el.getAttribute('role') ?? (el as HTMLInputElement).type ?? el.tagName.toLowerCase(),
          name,
          inView,
          ...typeof value === 'string' && value.length > 0 ? { value: value.slice(0, 120) } : {},
        })
      }
      const raw = document.body.innerText ?? ''
      return {
        url: location.href,
        title: document.title,
        elements: out,
        elementsTruncated: seen.length > maxElements,
        text: raw.slice(0, cap),
        truncated: raw.length > cap,
      }
    }, { cap: maxChars, maxElements: READ_MAX_ELEMENTS })

    entry.refs = new Map(harvested.elements.map(
      (element: ElementRef) => [element.ref, `[data-xlaunch-ref="${element.ref}"]`],
    ))
    return {
      pageId: entry.id,
      url: harvested.url,
      title: harvested.title,
      text: harvested.text,
      elements: harvested.elements,
      truncated: harvested.truncated,
      elementsTruncated: harvested.elementsTruncated,
    }
  }

  /**
   * Click a control by a ref from the latest {@link read}.
   * @param pageId - an open page.
   * @param ref - a ref the latest read handed out.
   * @returns the page's state after the click.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`, or `BROWSER_REF_STALE`
   *   when the ref predates the current document.
   */
  async click(pageId: PageId, ref: string): Promise<PageState> {
    const entry = this.entryOf(pageId)
    await this.locatorOf(entry, ref).click()
    // A click routinely navigates or rewrites the DOM, so the refs the last
    // read handed out are no longer trustworthy.
    entry.refs.clear()
    return this.stateOf(entry)
  }

  /**
   * Replace a field's contents with `text`.
   *
   * This fills the field rather than typing into it, so whatever it held is
   * gone; use {@link typeText} to send keystrokes to whatever has focus.
   * @param pageId - an open page.
   * @param ref - a ref the latest read handed out.
   * @param text - the field's new contents.
   * @returns the page's state after the field is set.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND` or `BROWSER_REF_STALE`.
   */
  async type(pageId: PageId, ref: string, text: string): Promise<PageState> {
    const entry = this.entryOf(pageId)
    await this.locatorOf(entry, ref).fill(text)
    return this.stateOf(entry)
  }

  /**
   * Press one key on the page's keyboard, whatever holds focus.
   * @param pageId - an open page.
   * @param key - a Playwright key name, such as `Enter` or `PageDown`.
   * @returns the page's state after the key is handled.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
   */
  async press(pageId: PageId, key: string): Promise<PageState> {
    const entry = this.entryOf(pageId)
    await entry.page.keyboard.press(key)
    entry.refs.clear()
    return this.stateOf(entry)
  }

  /**
   * Click a viewport coordinate, for what a ref cannot name — a canvas, a map,
   * an element drawn without any accessible handle.
   * @param pageId - an open page.
   * @param x - viewport x in CSS pixels, as {@link frame} captured it.
   * @param y - viewport y in CSS pixels, as {@link frame} captured it.
   * @returns the page's state after the click.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
   */
  async clickAt(pageId: PageId, x: number, y: number): Promise<PageState> {
    const entry = this.entryOf(pageId)
    await entry.page.mouse.click(x, y)
    // A click routinely navigates or rewrites the DOM, so the refs the last
    // read handed out are no longer trustworthy.
    entry.refs.clear()
    return this.stateOf(entry)
  }

  /**
   * Type `text` as keystrokes into whatever holds focus, leaving anything
   * already there in place.
   * @param pageId - an open page.
   * @param text - the characters to send.
   * @returns the page's state after the text is typed.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
   */
  async typeText(pageId: PageId, text: string): Promise<PageState> {
    const entry = this.entryOf(pageId)
    await entry.page.keyboard.type(text)
    return this.stateOf(entry)
  }

  /**
   * The viewport a frame was captured at. Read from the page, because the
   * configured size may already differ from the one this Chromium launched with.
   */
  private viewportOf(entry: OpenPage): { width: number; height: number } {
    const size = entry.page.viewportSize()
    if (size === null) {
      throw new BrowserError(`page "${entry.id}" reports no viewport`, 'BROWSER_PAGE_NOT_FOUND')
    }
    return { width: size.width, height: size.height }
  }

  /**
   * Capture the viewport as a PNG, with the size it was captured at so a
   * coordinate in the image can be handed back to {@link clickAt}.
   * @param pageId - an open page.
   * @returns the page's state, the PNG as base64, and the viewport size.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
   */
  async frame(pageId: PageId): Promise<PageFrame> {
    const entry = this.entryOf(pageId)
    const png = await entry.page.screenshot({ type: 'png' })
    return {
      ...await this.stateOf(entry),
      pngBase64: png.toString('base64'),
      ...this.viewportOf(entry),
    }
  }

  /**
   * Capture the viewport as a JPEG, for a pane showing the page as it is
   * driven. Lossy and much smaller than {@link frame}, which is the one to use
   * when the image is read rather than watched.
   * @param pageId - an open page.
   * @returns the page's state, the JPEG as base64, and the viewport size.
   * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
   */
  async liveFrame(pageId: PageId): Promise<PageLiveFrame> {
    const entry = this.entryOf(pageId)
    const jpeg = await entry.page.screenshot({ type: 'jpeg', quality: LIVE_FRAME_QUALITY })
    return {
      ...await this.stateOf(entry),
      jpegBase64: jpeg.toString('base64'),
      ...this.viewportOf(entry),
    }
  }

  /**
   * Close one page. Closing the last one also shuts Chromium down, so an idle
   * harness holds no browser.
   *
   * A page that is already gone is not an error: closing twice is the same
   * outcome as closing once.
   * @param pageId - the page to close.
   */
  async close(pageId: PageId): Promise<void> {
    const entry = this.openPages.get(pageId)
    this.openPages.delete(pageId)
    if (entry !== undefined && !entry.page.isClosed()) await entry.page.close()
    if (this.openPages.size === 0 && this.launchIsStale()) await this.shutdown()
  }

  /**
   * The caller's own open pages, skipping any the browser has since closed.
   * @param owner - the caller whose pages to list.
   * @returns one state per live page, in no guaranteed order.
   */
  async pages(owner: string): Promise<readonly PageState[]> {
    const live = [...this.openPages.values()].filter(
      entry => entry.owner === owner && !entry.page.isClosed(),
    )
    return Promise.all(live.map(entry => this.stateOf(entry)))
  }
}

/**
 * Reject a configuration the runtime could not act on, for constraints the
 * schema does not express: every scheme must be a URL protocol as
 * `URL.protocol` reports it, and `file:` stays closed (see
 * {@link BrowserRuntimeConfig.allowedSchemes}).
 * @param config - the resolved section, schema-valid by construction.
 * @throws {TypeError} naming the offending scheme.
 */
export function assertServiceableBrowserConfig(config: BrowserRuntimeConfig): void {
  if (config.allowedSchemes.length === 0) {
    throw new TypeError('browser.allowedSchemes is empty; the browser could open nothing')
  }
  for (const scheme of config.allowedSchemes) {
    if (!/^[a-z][a-z0-9+.-]*:$/.test(scheme)) {
      throw new TypeError(`browser.allowedSchemes entry "${scheme}" is not a URL protocol such as "https:"`)
    }
    if (scheme === 'file:') {
      throw new TypeError('browser.allowedSchemes cannot contain "file:"; files are read through the agent\'s own tools')
    }
  }
}

export default BrowserRuntime
