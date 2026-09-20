/**
 * Browser capability vocabulary: the request and result shapes every consumer
 * of `ctx.browser` speaks, plus the error taxonomy.
 *
 * The seam is deliberately small. A page is addressed by a stable `pageId`, an
 * element by an `ref` the accessibility read hands out, and every operation
 * reports what the page became rather than whether a call succeeded — an agent
 * driving a browser needs the resulting state, not an acknowledgement.
 *
 * @module @xlaunch/browser/types
 */

/** Stable identity of one open page for the life of its context. */
export type PageId = string & { readonly __brand: 'PageId' }

/** Mint a page identity. */
export function PageId(value: string): PageId {
  return value as PageId
}

/** Failure taxonomy; every code is actionable by the caller. */
export type BrowserErrorCode =
  /** The runtime could not start a browser at all. */
  | 'BROWSER_LAUNCH_FAILED'
  /** The addressed page is closed or was never opened. */
  | 'BROWSER_PAGE_NOT_FOUND'
  /** The addressed element reference is stale — re-read the page. */
  | 'BROWSER_REF_STALE'
  /** Navigation did not reach a document within the deadline. */
  | 'BROWSER_NAVIGATION_TIMEOUT'
  /** The operation exceeded its deadline. */
  | 'BROWSER_TIMEOUT'
  /** The target URL is refused by policy. */
  | 'BROWSER_URL_BLOCKED'

/** A browser operation that failed, carrying a code the caller can branch on. */
export class BrowserError extends Error {
  /** @param message - human-facing description. @param code - branchable taxonomy code. */
  constructor(message: string, readonly code: BrowserErrorCode) {
    super(message)
    this.name = 'BrowserError'
  }
}

/** One interactive element as the accessibility read reports it. */
export interface ElementRef {
  /** Address used by click/type; stale once the page mutates structurally. */
  readonly ref: string
  /** ARIA role, or the tag name when the element has no implicit role. */
  readonly role: string
  /** Accessible name, trimmed. */
  readonly name: string
  /** Current value for form controls. */
  readonly value?: string
  /** Whether the control is inside the viewport right now; one that is not needs scrolling to be seen. */
  readonly inView: boolean
}

/** What every operation reports back: the page as it now stands. */
export interface PageState {
  /** The page this state describes. */
  readonly pageId: PageId
  /** Current committed URL. */
  readonly url: string
  /** Document title. */
  readonly title: string
}

/** A page read: its state plus the content the caller asked for. */
export interface PageRead extends PageState {
  /** Visible text, capped by the request. */
  readonly text: string
  /** Interactive elements addressable by `ref`. */
  readonly elements: readonly ElementRef[]
  /** True when `text` was cut at the cap. */
  readonly truncated: boolean
  /** True when the page holds more controls than one read lists; the far end of the page was dropped. */
  readonly elementsTruncated: boolean
}

/** A captured frame, for the pane and for the model's eyes. */
export interface PageFrame extends PageState {
  /** PNG bytes, base64 — directly usable as a data URI and as an image block. */
  readonly pngBase64: string
  /** Captured viewport width in CSS pixels. */
  readonly width: number
  /** Captured viewport height in CSS pixels. */
  readonly height: number
}

/** One lossy viewport capture for a live view; smaller than a {@link PageFrame}. */
export interface PageLiveFrame extends PageState {
  /** JPEG bytes, base64 — a view refreshed several times a second cannot afford PNG. */
  readonly jpegBase64: string
  /** Captured viewport width in CSS pixels. */
  readonly width: number
  /** Captured viewport height in CSS pixels. */
  readonly height: number
}

/** The host-side browser seam published as `ctx.browser`. */
export interface BrowserService {
  /**
   * Open a page, or reuse the one already open for this owner.
   * @param owner - the scope the page belongs to; pages are per-owner.
   * @param url - absolute URL to navigate to.
   * @returns the page state once the document has committed.
   */
  open(owner: string, url: string): Promise<PageState>
  /**
   * Navigate an open page.
   * @param pageId - the page to drive.
   * @param url - absolute URL.
   * @returns the page state once the document has committed.
   */
  navigate(pageId: PageId, url: string): Promise<PageState>
  /**
   * Read a page's text and interactive elements.
   * @param pageId - the page to read.
   * @param maxChars - cap on returned text.
   * @returns the read.
   */
  read(pageId: PageId, maxChars: number): Promise<PageRead>
  /**
   * Click an element addressed by a ref from {@link read}.
   * @param pageId - the page to drive.
   * @param ref - element address.
   * @returns the page state after the click settles.
   */
  click(pageId: PageId, ref: string): Promise<PageState>
  /**
   * Type into an element addressed by a ref from {@link read}.
   * @param pageId - the page to drive.
   * @param ref - element address.
   * @param text - text to enter, replacing the current value.
   * @returns the page state after the value is set.
   */
  type(pageId: PageId, ref: string, text: string): Promise<PageState>
  /**
   * Press a key on the focused element.
   * @param pageId - the page to drive.
   * @param key - a Playwright key name, e.g. `Enter`.
   * @returns the page state after the key settles.
   */
  press(pageId: PageId, key: string): Promise<PageState>
  /**
   * Click at a viewport coordinate.
   *
   * The pane's input is a point, not a reference: an operator clicks what they
   * see. Refs stay the model's address space, coordinates stay the operator's,
   * and both land on the same page.
   * @param pageId - the page to drive.
   * @param x - CSS pixels from the viewport's left edge.
   * @param y - CSS pixels from the viewport's top edge.
   * @returns the page state after the click settles.
   */
  clickAt(pageId: PageId, x: number, y: number): Promise<PageState>
  /**
   * Type into whatever currently has focus.
   * @param pageId - the page to drive.
   * @param text - text to insert at the caret.
   * @returns the page state after the text lands.
   */
  typeText(pageId: PageId, text: string): Promise<PageState>
  /**
   * Capture the viewport.
   * @param pageId - the page to capture.
   * @returns the frame.
   */
  frame(pageId: PageId): Promise<PageFrame>
  /**
   * Capture the viewport for a live view.
   * @param pageId - the page to capture.
   * @returns the page state plus a JPEG of the viewport.
   */
  liveFrame(pageId: PageId): Promise<PageLiveFrame>
  /**
   * Close a page.
   * @param pageId - the page to close.
   */
  close(pageId: PageId): Promise<void>
  /**
   * List the pages open for one owner.
   * @param owner - the scope to list.
   * @returns each open page's state.
   */
  pages(owner: string): Promise<readonly PageState[]>
}
