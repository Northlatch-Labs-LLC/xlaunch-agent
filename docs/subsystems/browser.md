# Browser

The Browser subsystem is a real Chromium driven on the host, addressed by page id, with input forwarded from either the model or the harness UI. `ctx.browser` owns the pages; `ctx.browserController` exposes them to the client over Typert Remote so the pane and the model drive the same page — one browser, two drivers, never a screenshot of one thing and a click on another.

The browser lives on the host rather than in the harness page because the harness is served as an ordinary web page: an iframe cannot load a site that sends `X-Frame-Options`, which is most of the web. Driving Chromium on the host and shipping frames to the pane works in the web profile and the desktop shell alike.

Chromium starts lazily on first use, so composing the plugin costs nothing until something browses, and closing the last page shuts it down again.

## Pages and refs

A page is opened by an owner and listed only to that owner, so two callers driving one Chromium never see each other's tabs. A read harvests the page's text, its addressable controls, its address and its title in one evaluation, so they describe the same instant; each control comes back with a `ref` that a click or a fill accepts. A ref is only valid until the page changes — a click, a key press or a navigation drops the refs the last read handed out — and a stale one is refused rather than silently addressing something else.

A frame is the viewport as a PNG with the size it was captured at, so a coordinate in the image can be handed back as a click. A live frame is the same as a smaller JPEG, for a pane watching the page rather than reading it.

## The `browser` tool

`@xlaunch/tool-browser` registers the model-facing `browser` tool over `ctx.browser`: `open` a URL, then `click` and `type` using a ref from the latest result, `press` a key, `navigate` to another URL. Every action returns the page's state afterwards.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxbrowser--browserruntime"></a>

### `ctx.browser` — `BrowserRuntime`

The browser service. Registered as `ctx.browser`.

Chromium is started on first use and shut down with the plugin. Pages are keyed by owner so one session's browsing never lands in another's window.

```ts cordis-catalog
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
async open(owner: string, url: string): Promise<PageState>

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
async navigate(pageId: PageId, url: string): Promise<PageState>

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
async read(pageId: PageId, maxChars: number): Promise<PageRead>

/**
 * Click a control by a ref from the latest {@link read}.
 * @param pageId - an open page.
 * @param ref - a ref the latest read handed out.
 * @returns the page's state after the click.
 * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`, or `BROWSER_REF_STALE`
 *   when the ref predates the current document.
 */
async click(pageId: PageId, ref: string): Promise<PageState>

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
async type(pageId: PageId, ref: string, text: string): Promise<PageState>

/**
 * Press one key on the page's keyboard, whatever holds focus.
 * @param pageId - an open page.
 * @param key - a Playwright key name, such as `Enter` or `PageDown`.
 * @returns the page's state after the key is handled.
 * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
 */
async press(pageId: PageId, key: string): Promise<PageState>

/**
 * Click a viewport coordinate, for what a ref cannot name — a canvas, a map,
 * an element drawn without any accessible handle.
 * @param pageId - an open page.
 * @param x - viewport x in CSS pixels, as {@link frame} captured it.
 * @param y - viewport y in CSS pixels, as {@link frame} captured it.
 * @returns the page's state after the click.
 * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
 */
async clickAt(pageId: PageId, x: number, y: number): Promise<PageState>

/**
 * Type `text` as keystrokes into whatever holds focus, leaving anything
 * already there in place.
 * @param pageId - an open page.
 * @param text - the characters to send.
 * @returns the page's state after the text is typed.
 * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
 */
async typeText(pageId: PageId, text: string): Promise<PageState>

/**
 * Capture the viewport as a PNG, with the size it was captured at so a
 * coordinate in the image can be handed back to {@link clickAt}.
 * @param pageId - an open page.
 * @returns the page's state, the PNG as base64, and the viewport size.
 * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
 */
async frame(pageId: PageId): Promise<PageFrame>

/**
 * Capture the viewport as a JPEG, for a pane showing the page as it is
 * driven. Lossy and much smaller than {@link frame}, which is the one to use
 * when the image is read rather than watched.
 * @param pageId - an open page.
 * @returns the page's state, the JPEG as base64, and the viewport size.
 * @throws {BrowserError} `BROWSER_PAGE_NOT_FOUND`.
 */
async liveFrame(pageId: PageId): Promise<PageLiveFrame>

/**
 * Close one page. Closing the last one also shuts Chromium down, so an idle
 * harness holds no browser.
 *
 * A page that is already gone is not an error: closing twice is the same
 * outcome as closing once.
 * @param pageId - the page to close.
 */
async close(pageId: PageId): Promise<void>

/**
 * The caller's own open pages, skipping any the browser has since closed.
 * @param owner - the caller whose pages to list.
 * @returns one state per live page, in no guaranteed order.
 */
async pages(owner: string): Promise<readonly PageState[]>
```

Source: [`packages/browser/browser/src/index.ts`](../../packages/browser/browser/src/index.ts)

<a id="ctxbrowsercontroller--browsercontroller"></a>

### `ctx.browserController` — `BrowserController`

Host service backing the generated `ctx.remote.browser` namespace.

```ts cordis-catalog
/**
 * List the pages open for one surface.
 * @param request - the owning surface.
 * @returns every open page's committed state.
 */
@Remote('list') async list(request: BrowserListRequest): Promise<BrowserPagesValue>

/**
 * Open a URL in a new page.
 * @param request - owning surface and absolute URL.
 * @returns the page state once the document commits.
 */
@Remote('open') async open(request: BrowserOpenRequest): Promise<BrowserPageValue>

/**
 * Navigate an open page.
 * @param request - page and absolute URL.
 * @returns the page state once the document commits.
 */
@Remote('navigate') async navigate(request: BrowserNavigateRequest): Promise<BrowserPageValue>

/**
 * Read a page's text and addressable elements.
 * @param request - the page to read.
 * @returns the read, capped for a pane rather than for mining.
 */
@Remote('read') async read(request: BrowserPageRequest): Promise<BrowserReadValue>

/**
 * Click an element the latest read addressed.
 * @param request - page and element address.
 * @returns the page state after the click settles.
 */
@Remote('click') async click(request: BrowserClickRequest): Promise<BrowserPageValue>

/**
 * Set an element's value.
 * @param request - page, element address, and replacement text.
 * @returns the page state after the value is set.
 */
@Remote('type') async type(request: BrowserTypeRequest): Promise<BrowserPageValue>

/**
 * Press a key on the focused element.
 * @param request - page and key name.
 * @returns the page state after the key settles.
 */
@Remote('press') async press(request: BrowserPressRequest): Promise<BrowserPageValue>

/**
 * Click a viewport coordinate.
 *
 * The pane's input is a point because an operator clicks what they see;
 * refs remain the model's address space. Both land on the same page.
 * @param request - page and viewport coordinates.
 * @returns the page state after the click settles.
 */
@Remote('clickAt') async clickAt(request: BrowserClickAtRequest): Promise<BrowserPageValue>

/**
 * Type into whatever currently has focus.
 * @param request - page and text.
 * @returns the page state after the text lands.
 */
@Remote('typeText') async typeText(request: BrowserTypeTextRequest): Promise<BrowserPageValue>

/**
 * Capture the viewport for the pane.
 * @param request - the page to capture.
 * @returns the frame with PNG bytes as base64.
 */
@Remote('frame') async frame(request: BrowserPageRequest): Promise<BrowserFrameValue>

/**
 * Capture the viewport for a live view: lossy and small, for a pane that
 * refreshes while it is on screen.
 * @param request - the page to capture.
 * @returns the page state and a JPEG of its viewport.
 */
@Remote('liveFrame') async liveFrame(request: BrowserPageRequest): Promise<BrowserLiveFrameValue>

/**
 * Close a page.
 * @param request - the page to close.
 * @returns the acknowledgement.
 */
@Remote('close') async close(request: BrowserPageRequest): Promise<BrowserClosedValue>
```

Source: [`packages/api/browser-controller/src/index.ts`](../../packages/api/browser-controller/src/index.ts)
<!-- END GENERATED cordis-surface -->
