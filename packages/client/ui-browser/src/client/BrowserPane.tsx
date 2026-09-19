/**
 * The Browser tool: a live view of the host browser, driven by the operator.
 *
 * The view is a stream of viewport captures taken on the host, so a click here
 * is a coordinate, not a DOM event. The pane maps the click back into viewport
 * pixels and sends it to the page. Pages belong to an owner, and the pane uses
 * the open session as that owner — the same one the agent's browser tool uses —
 * so the operator watches and drives the page the agent is on, not a copy.
 *
 * The refresh loop runs only while the panel is on screen and the tab is in
 * front. Each capture is requested after the previous one lands, so a slow host
 * slows the view down instead of queueing work behind it.
 *
 * @module @xlaunch/client-ui-browser/BrowserPane
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { BrowserLiveFrameValue, BrowserPageValue } from '@xlaunch/api-browser-controller/types'
import { Button, Input } from '@xlaunch/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import css from './BrowserPane.module.css'

/** What the registration supplies to the pane. */
export interface BrowserPaneInjected {
  /** List the pages an owner has open. */
  pages: (owner: string) => Promise<readonly BrowserPageValue[]>
  /** Open a URL in a new page for an owner. */
  open: (owner: string, url: string) => Promise<BrowserPageValue>
  /** Navigate an open page. */
  navigate: (pageId: string, url: string) => Promise<BrowserPageValue>
  /** Click a viewport coordinate. */
  clickAt: (pageId: string, x: number, y: number) => Promise<BrowserPageValue>
  /** Type into whatever has focus. */
  typeText: (pageId: string, text: string) => Promise<BrowserPageValue>
  /** Press a single key. */
  press: (pageId: string, key: string) => Promise<BrowserPageValue>
  /** Capture the viewport for the live view. */
  liveFrame: (pageId: string) => Promise<BrowserLiveFrameValue>
  /** Close a page. */
  close: (pageId: string) => Promise<void>
}

/** Props composed for this workbench tool. */
export type BrowserPaneProps =
  PropsRuntime<'workbench.tool'>
  & InjectFace<BrowserPaneInjected>
  & PropsLocale<'browser.pane'>

/** Owner used before any session exists, so the tool is usable from the start screen. */
const NO_SESSION_OWNER = 'harness-pane'
/** Pause between one capture landing and the next request. */
const FRAME_GAP_MS = 250
/** How often an empty pane looks for a page the agent has opened. */
const ADOPT_POLL_MS = 1500
/** Back-off after a failed capture, so a broken page is not hammered. */
const FAILURE_GAP_MS = 2000

/** Keys forwarded as key presses rather than as typed text. */
const CONTROL_KEYS = new Set([
  'Enter', 'Tab', 'Escape', 'Backspace', 'Delete',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
])

/** Resolve after a delay, or at once when the signal aborts. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
  })
}

/** Track whether the document is in front; a hidden tab needs no frames. */
function useDocumentVisible(): boolean {
  const [shown, setShown] = useState(() => document.visibilityState === 'visible')
  useEffect(() => {
    const update = (): void => { setShown(document.visibilityState === 'visible') }
    document.addEventListener('visibilitychange', update)
    return () => { document.removeEventListener('visibilitychange', update) }
  }, [])
  return shown
}

/**
 * Render the Browser tool.
 * @param props - panel visibility, the session, the page actions and the locale seat.
 * @returns the tool.
 */
export function BrowserPane({
  visible, sessionId, pages, open, navigate, clickAt, typeText, press, liveFrame, close, t,
}: BrowserPaneProps) {
  const owner = sessionId === undefined ? NO_SESSION_OWNER : String(sessionId)
  const [pageId, setPageId] = useState<string | undefined>(undefined)
  const [shot, setShot] = useState<BrowserLiveFrameValue | undefined>(undefined)
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const imageRef = useRef<HTMLImageElement>(null)
  // While the operator is typing an address, captures must not overwrite it.
  const editing = useRef(false)
  const documentVisible = useDocumentVisible()
  const live = visible && documentVisible

  // A different session is a different owner: drop the old page and look again.
  useEffect(() => {
    setPageId(undefined)
    setShot(undefined)
    setAddress('')
    setError(undefined)
  }, [owner])

  // With nothing open, watch for a page this owner gains — the agent opening
  // one mid-turn shows up here without the operator doing anything.
  useEffect(() => {
    if (!live || pageId !== undefined) return
    const abort = new AbortController()
    void (async () => {
      while (!abort.signal.aborted) {
        try {
          const first = (await pages(owner))[0]
          if (abort.signal.aborted) return
          if (first !== undefined) { setError(undefined); setPageId(first.pageId); return }
        } catch (cause: unknown) {
          if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause))
        }
        await pause(ADOPT_POLL_MS, abort.signal)
      }
    })()
    return () => { abort.abort() }
  }, [live, pageId, owner, pages])

  // The refresh loop.
  useEffect(() => {
    if (!live || pageId === undefined) return
    const abort = new AbortController()
    void (async () => {
      while (!abort.signal.aborted) {
        try {
          const next = await liveFrame(pageId)
          if (abort.signal.aborted) return
          setShot(next)
          setError(undefined)
          if (!editing.current) setAddress(next.url)
          await pause(FRAME_GAP_MS, abort.signal)
        } catch (cause: unknown) {
          if (abort.signal.aborted) return
          const message = cause instanceof Error ? cause.message : String(cause)
          // A page the host no longer has is not an error to sit on: release it
          // and let the adopt loop find whatever the owner has now.
          if (message.includes('BROWSER_PAGE_NOT_FOUND')) { setPageId(undefined); setShot(undefined); return }
          setError(message)
          await pause(FAILURE_GAP_MS, abort.signal)
        }
      }
    })()
    return () => { abort.abort() }
  }, [live, pageId, liveFrame])

  /** Run one action; the refresh loop shows its result. */
  const act = useCallback(async (operation: () => Promise<BrowserPageValue>) => {
    setBusy(true)
    setError(undefined)
    try {
      const state = await operation()
      setPageId(state.pageId)
      if (!editing.current) setAddress(state.url)
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }, [])

  const go = useCallback(() => {
    const typed = address.trim()
    if (typed === '') return
    const url = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`
    editing.current = false
    void act(() => (pageId === undefined ? open(owner, url) : navigate(pageId, url)))
  }, [address, pageId, owner, open, navigate, act])

  /** Map a click on the rendered image back to host viewport pixels. */
  const onFrameClick = useCallback((event: React.MouseEvent<HTMLImageElement>) => {
    const image = imageRef.current
    if (image === null || shot === undefined || pageId === undefined) return
    const box = image.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) return
    const x = Math.round((event.clientX - box.left) * (shot.width / box.width))
    const y = Math.round((event.clientY - box.top) * (shot.height / box.height))
    void act(() => clickAt(pageId, x, y))
  }, [shot, pageId, clickAt, act])

  const onFrameKey = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (pageId === undefined) return
    if (CONTROL_KEYS.has(event.key)) {
      event.preventDefault()
      void act(() => press(pageId, event.key))
      return
    }
    // Single printable characters only; modifier chords belong to the harness.
    if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault()
      void act(() => typeText(pageId, event.key))
    }
  }, [pageId, press, typeText, act])

  return (
    <div className={css['root']}>
      <div className={css['bar']}>
        <Input
          className={css['address'] ?? ''}
          value={address}
          placeholder={t('address')}
          onFocus={() => { editing.current = true }}
          onBlur={() => { editing.current = false }}
          onChange={(event) => { setAddress(event.target.value) }}
          onKeyDown={(event) => { if (event.key === 'Enter') go() }}
          aria-label={t('address')}
        />
        <Button onClick={go} disabled={busy}>{busy ? t('working') : t('go')}</Button>
        {pageId === undefined
          ? null
          : (
            <Button
              onClick={() => {
                const closing = pageId
                setPageId(undefined)
                setShot(undefined)
                setAddress('')
                void close(closing).catch(() => {})
              }}
            >
              {t('close')}
            </Button>
          )}
      </div>

      {error === undefined ? null : <p className={css['error']}>{error}</p>}

      {shot === undefined
        ? <p className={css['empty']}>{sessionId === undefined ? t('empty') : t('emptySession')}</p>
        : (
          <div
            className={css['stage']}
            tabIndex={0}
            role="application"
            aria-label={shot.title}
            onKeyDown={onFrameKey}
          >
            <img
              ref={imageRef}
              className={css['frame']}
              src={`data:image/jpeg;base64,${shot.jpegBase64}`}
              alt={shot.title}
              onClick={onFrameClick}
              draggable={false}
            />
          </div>
        )}

      {shot === undefined
        ? null
        : (
          <p className={css['status']}>
            <span className={css['liveDot']} data-live={live || undefined} aria-hidden="true" />
            {live ? t('live') : t('paused')}
            {' · '}
            {shot.title}
          </p>
        )}
    </div>
  )
}
