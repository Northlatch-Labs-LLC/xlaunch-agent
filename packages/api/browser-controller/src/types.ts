/**
 * Wire vocabulary shared by the browser Remote's host and client halves.
 *
 * The pane and the model drive the same host browser, so these shapes mirror
 * the `ctx.browser` seam rather than introducing a second model of a page.
 *
 * @module @xlaunch/api-browser-controller/types
 */

/** Identity of one open page, as a plain string on the wire. */
export type BrowserPageId = string

/** Request carrying only the owning surface. */
export interface BrowserListRequest {
  /** Which surface's pages to list; the pane uses one fixed owner. */
  readonly owner: string
}

/** Request to open a URL in a new page. */
export interface BrowserOpenRequest {
  /** Owning surface. */
  readonly owner: string
  /** Absolute URL. */
  readonly url: string
}

/** Request addressed to one open page. */
export interface BrowserPageRequest {
  /** The page to drive. */
  readonly pageId: BrowserPageId
}

/** Request to navigate an open page. */
export interface BrowserNavigateRequest extends BrowserPageRequest {
  /** Absolute URL. */
  readonly url: string
}

/** Request to click an element. */
export interface BrowserClickRequest extends BrowserPageRequest {
  /** Element address from the latest read. */
  readonly ref: string
}

/** Request to set an element's value. */
export interface BrowserTypeRequest extends BrowserClickRequest {
  /** Replacement value. */
  readonly text: string
}

/** Request to click a viewport coordinate. */
export interface BrowserClickAtRequest extends BrowserPageRequest {
  /** CSS pixels from the viewport's left edge. */
  readonly x: number
  /** CSS pixels from the viewport's top edge. */
  readonly y: number
}

/** Request to type into whatever currently has focus. */
export interface BrowserTypeTextRequest extends BrowserPageRequest {
  /** Text to insert at the caret. */
  readonly text: string
}

/** Request to press a key on the focused element. */
export interface BrowserPressRequest extends BrowserPageRequest {
  /** Key name, e.g. `Enter`. */
  readonly key: string
}

/** One page's committed state. */
export interface BrowserPageValue {
  readonly pageId: BrowserPageId
  readonly url: string
  readonly title: string
}

/** A list of open pages. */
export interface BrowserPagesValue {
  readonly pages: readonly BrowserPageValue[]
}

/** One addressable element. */
export interface BrowserElementValue {
  readonly ref: string
  readonly role: string
  readonly name: string
  readonly value?: string
}

/** A page read. */
export interface BrowserReadValue extends BrowserPageValue {
  readonly text: string
  readonly truncated: boolean
  readonly elements: readonly BrowserElementValue[]
}

/** A captured frame. PNG bytes ride as base64 so the pane can use a data URI. */
export interface BrowserFrameValue extends BrowserPageValue {
  readonly pngBase64: string
  readonly width: number
  readonly height: number
}

/** One live-view capture of a page's viewport. */
export interface BrowserLiveFrameValue extends BrowserPageValue {
  readonly jpegBase64: string
  readonly width: number
  readonly height: number
}

/** Acknowledgement that a page was closed. */
export interface BrowserClosedValue {
  readonly closed: true
}
