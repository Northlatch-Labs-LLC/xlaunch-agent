/**
 * Host browser Remote owner: the pane's door onto `ctx.browser`.
 *
 * The operator and the model drive ONE browser. Rather than give the pane its
 * own browser — which would mean a screenshot of one page and a click on
 * another — this Remote forwards to the same seam the `browser` tool uses, so
 * whatever the operator does is visible to the agent's next read and vice
 * versa.
 *
 * Every verb resolves `ctx.browser` at call time through `ctx.get`: a
 * deployment that composes this controller without a browser answers
 * `browser/unavailable` instead of failing to mount.
 *
 * @module @xlaunch/api-browser-controller
 */

import { Context } from '@xlaunch/cordis'
import type { PageId } from '@xlaunch/browser'
import { BrowserError } from '@xlaunch/browser'
import { Remote, RemoteError, TypertRemoteService } from '@xlaunch/typert-protocol'
import type {
  BrowserClickAtRequest,
  BrowserClickRequest,
  BrowserClosedValue,
  BrowserFrameValue,
  BrowserLiveFrameValue,
  BrowserListRequest,
  BrowserNavigateRequest,
  BrowserOpenRequest,
  BrowserPageRequest,
  BrowserPageValue,
  BrowserPagesValue,
  BrowserPressRequest,
  BrowserReadValue,
  BrowserTypeRequest,
  BrowserTypeTextRequest,
} from './types.ts'

export type * from './types.ts'

declare module '@xlaunch/typert-protocol' {
  /**
   * Browser failures the pane can branch on. Each mirrors a `BrowserError`
   * code from the seam, prefixed by this namespace so a caller reading a
   * Remote failure never has to guess which subsystem produced it.
   */
  interface RemoteErrorDetailsMap {
    /** This deployment composes no browser row. */
    'browser/unavailable': Record<string, never>
    /** Chromium could not be started. */
    'browser/BROWSER_LAUNCH_FAILED': Record<string, never>
    /** The addressed page is closed or was never opened. */
    'browser/BROWSER_PAGE_NOT_FOUND': Record<string, never>
    /** The element reference is stale; read the page again. */
    'browser/BROWSER_REF_STALE': Record<string, never>
    /** Navigation did not commit a document within the deadline. */
    'browser/BROWSER_NAVIGATION_TIMEOUT': Record<string, never>
    /** The operation exceeded its deadline. */
    'browser/BROWSER_TIMEOUT': Record<string, never>
    /** The target URL is refused by policy. */
    'browser/BROWSER_URL_BLOCKED': Record<string, never>
  }
}

declare module '@xlaunch/cordis' {
  interface Context {
    /** Host owner of the Session-independent `browser` Remote namespace. */
    browserController: BrowserController
  }
}

/** Cap on text one pane read returns. The pane shows a page; it does not mine it. */
const PANE_READ_MAX_CHARS = 8_000

/** Host service backing the generated `ctx.remote.browser` namespace. */
export class BrowserController extends TypertRemoteService {
  static inject = ['typert']

  /** @param ctx - Host context; the browser seam is resolved per call. */
  constructor(ctx: Context) {
    super(ctx, 'browserController', { namespace: 'browser' })
  }

  /** Resolve the seam, or say plainly that this deployment has no browser. */
  private seam() {
    const browser = this.ctx.get('browser')
    if (browser === undefined) {
      throw new RemoteError(
        'browser/unavailable',
        'this deployment composes no browser: add the @xlaunch/browser row',
        {},
      )
    }
    return browser
  }

  /** Translate a seam failure into a Remote failure carrying the same code. */
  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (error: unknown) {
      if (error instanceof BrowserError) {
        throw new RemoteError(`browser/${error.code}`, error.message, {})
      }
      throw new RemoteError('gateway/internal', `browser operation failed: ${String(error)}`, {})
    }
  }

  /**
   * List the pages open for one surface.
   * @param request - the owning surface.
   * @returns every open page's committed state.
   */
  @Remote('list')
  async list(request: BrowserListRequest): Promise<BrowserPagesValue> {
    const pages = await this.run(() => this.seam().pages(request.owner))
    return { pages: pages.map(page => ({ ...page, pageId: String(page.pageId) })) }
  }

  /**
   * Open a URL in a new page.
   * @param request - owning surface and absolute URL.
   * @returns the page state once the document commits.
   */
  @Remote('open')
  async open(request: BrowserOpenRequest): Promise<BrowserPageValue> {
    const state = await this.run(() => this.seam().open(request.owner, request.url))
    return { ...state, pageId: String(state.pageId) }
  }

  /**
   * Navigate an open page.
   * @param request - page and absolute URL.
   * @returns the page state once the document commits.
   */
  @Remote('navigate')
  async navigate(request: BrowserNavigateRequest): Promise<BrowserPageValue> {
    const state = await this.run(
      () => this.seam().navigate(request.pageId as PageId, request.url),
    )
    return { ...state, pageId: String(state.pageId) }
  }

  /**
   * Read a page's text and addressable elements.
   * @param request - the page to read.
   * @returns the read, capped for a pane rather than for mining.
   */
  @Remote('read')
  async read(request: BrowserPageRequest): Promise<BrowserReadValue> {
    const read = await this.run(
      () => this.seam().read(request.pageId as PageId, PANE_READ_MAX_CHARS),
    )
    return {
      pageId: String(read.pageId),
      url: read.url,
      title: read.title,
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

  /**
   * Click an element the latest read addressed.
   * @param request - page and element address.
   * @returns the page state after the click settles.
   */
  @Remote('click')
  async click(request: BrowserClickRequest): Promise<BrowserPageValue> {
    const state = await this.run(
      () => this.seam().click(request.pageId as PageId, request.ref),
    )
    return { ...state, pageId: String(state.pageId) }
  }

  /**
   * Set an element's value.
   * @param request - page, element address, and replacement text.
   * @returns the page state after the value is set.
   */
  @Remote('type')
  async type(request: BrowserTypeRequest): Promise<BrowserPageValue> {
    const state = await this.run(
      () => this.seam().type(request.pageId as PageId, request.ref, request.text),
    )
    return { ...state, pageId: String(state.pageId) }
  }

  /**
   * Press a key on the focused element.
   * @param request - page and key name.
   * @returns the page state after the key settles.
   */
  @Remote('press')
  async press(request: BrowserPressRequest): Promise<BrowserPageValue> {
    const state = await this.run(
      () => this.seam().press(request.pageId as PageId, request.key),
    )
    return { ...state, pageId: String(state.pageId) }
  }

  /**
   * Click a viewport coordinate.
   *
   * The pane's input is a point because an operator clicks what they see;
   * refs remain the model's address space. Both land on the same page.
   * @param request - page and viewport coordinates.
   * @returns the page state after the click settles.
   */
  @Remote('clickAt')
  async clickAt(request: BrowserClickAtRequest): Promise<BrowserPageValue> {
    const state = await this.run(
      () => this.seam().clickAt(request.pageId as PageId, request.x, request.y),
    )
    return { ...state, pageId: String(state.pageId) }
  }

  /**
   * Type into whatever currently has focus.
   * @param request - page and text.
   * @returns the page state after the text lands.
   */
  @Remote('typeText')
  async typeText(request: BrowserTypeTextRequest): Promise<BrowserPageValue> {
    const state = await this.run(
      () => this.seam().typeText(request.pageId as PageId, request.text),
    )
    return { ...state, pageId: String(state.pageId) }
  }

  /**
   * Capture the viewport for the pane.
   * @param request - the page to capture.
   * @returns the frame with PNG bytes as base64.
   */
  @Remote('frame')
  async frame(request: BrowserPageRequest): Promise<BrowserFrameValue> {
    const frame = await this.run(() => this.seam().frame(request.pageId as PageId))
    return {
      pageId: String(frame.pageId),
      url: frame.url,
      title: frame.title,
      pngBase64: frame.pngBase64,
      width: frame.width,
      height: frame.height,
    }
  }

  /**
   * Capture the viewport for a live view: lossy and small, for a pane that
   * refreshes while it is on screen.
   * @param request - the page to capture.
   * @returns the page state and a JPEG of its viewport.
   */
  @Remote('liveFrame')
  async liveFrame(request: BrowserPageRequest): Promise<BrowserLiveFrameValue> {
    const frame = await this.run(() => this.seam().liveFrame(request.pageId as PageId))
    return {
      pageId: String(frame.pageId),
      url: frame.url,
      title: frame.title,
      jpegBase64: frame.jpegBase64,
      width: frame.width,
      height: frame.height,
    }
  }

  /**
   * Close a page.
   * @param request - the page to close.
   * @returns the acknowledgement.
   */
  @Remote('close')
  async close(request: BrowserPageRequest): Promise<BrowserClosedValue> {
    await this.run(() => this.seam().close(request.pageId as PageId))
    return { closed: true }
  }
}

export default BrowserController
