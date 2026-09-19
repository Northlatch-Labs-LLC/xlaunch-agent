/**
 * Client half of the browser Remote.
 *
 * There is no client-side model here on purpose. A page's truth lives in the
 * host browser, not in a mirror: the pane asks for a frame, forwards an input,
 * and asks again. Mirroring page state in the browser would invent a second
 * source of truth for something the host already holds, and the two would drift
 * the moment a script on the page changed the DOM without our asking.
 *
 * Consumers inject `remote.browser` and call it directly; this module exists to
 * carry the wire vocabulary to them.
 *
 * @module @xlaunch/api-browser-controller/client
 */

export type {
  BrowserClickRequest,
  BrowserClosedValue,
  BrowserElementValue,
  BrowserFrameValue,
  BrowserLiveFrameValue,
  BrowserListRequest,
  BrowserNavigateRequest,
  BrowserOpenRequest,
  BrowserPageId,
  BrowserPageRequest,
  BrowserPageValue,
  BrowserPagesValue,
  BrowserPressRequest,
  BrowserReadValue,
  BrowserTypeRequest,
} from '../types.ts'
