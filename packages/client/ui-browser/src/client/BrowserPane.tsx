/**
 * The Browser pane: a live view of the host browser, driven by the operator.
 *
 * The frame is a PNG captured on the host, so a click here is a coordinate,
 * not a DOM event. The pane maps the click back into viewport pixels and sends
 * it to the same page the agent drives — the operator and the model share one
 * browser, so whatever is done here is visible to the agent's next read.
 *
 * Frames are pulled after each action rather than streamed. A stream would
 * keep Chromium screenshotting whether or not anyone is looking; pulling means
 * an idle pane costs nothing.
 *
 * @module @xlaunch/client-ui-browser/BrowserPane
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { BrowserFrameValue, BrowserPageValue } from '@xlaunch/api-browser-controller/client'
import { Button, Input } from '@xlaunch/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import css from './BrowserPane.module.css'

/** What the registration supplies to the pane. */
export interface BrowserPaneInjected {
  /** List the pages this surface already has open. */
  pages: () => Promise<readonly BrowserPageValue[]>
  /** Open a URL in a new page. */
  open: (url: string) => Promise<BrowserPageValue>
  /** Navigate an open page. */
  navigate: (pageId: string, url: string) => Promise<BrowserPageValue>
  /** Click a viewport coordinate. */
  clickAt: (pageId: string, x: number, y: number) => Promise<BrowserPageValue>
  /** Type into whatever has focus. */
  typeText: (pageId: string, text: string) => Promise<BrowserPageValue>
  /** Press a single key. */
  press: (pageId: string, key: string) => Promise<BrowserPageValue>
  /** Capture the viewport. */
  frame: (pageId: string) => Promise<BrowserFrameValue>
  /** Close a page. */
  close: (pageId: string) => Promise<void>
}

/** Props composed for this View entry. */
export type BrowserPaneProps =
  PropsRuntime<'conversation.view'>
  & InjectFace<BrowserPaneInjected>
  & PropsLocale<'browser.pane'>

/** Keys forwarded as key presses rather than as typed text. */
const CONTROL_KEYS = new Set([
  'Enter', 'Tab', 'Escape', 'Backspace', 'Delete',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
])

/**
 * Render the Browser pane.
 * @param props - the page actions and the locale seat.
 * @returns the pane.
 */
export function BrowserPane({ pages, open, navigate, clickAt, typeText, press, frame, close, t }: BrowserPaneProps) {
  const [pageId, setPageId] = useState<string | undefined>(undefined)
  const [shot, setShot] = useState<BrowserFrameValue | undefined>(undefined)
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const imageRef = useRef<HTMLImageElement>(null)

  /** Run one action, then pull the frame it produced. */
  const act = useCallback(async (operation: () => Promise<{ url: string; pageId: string }>) => {
    setBusy(true)
    setError(undefined)
    try {
      const state = await operation()
      setPageId(state.pageId)
      setAddress(state.url)
      setShot(await frame(state.pageId))
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }, [frame])

  // Adopt a page this surface already has open, so switching tabs does not
  // strand a browser the operator was using.
  useEffect(() => {
    let live = true
    pages().then(
      (list) => {
        const first = list[0]
        if (!live || first === undefined) return
        void act(async () => first)
      },
      () => {},
    )
    return () => { live = false }
  }, [pages, act])

  const go = useCallback(() => {
    const url = address.trim().length === 0
      ? ''
      : /^[a-z]+:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`
    if (url === '') return
    void act(() => (pageId === undefined ? open(url) : navigate(pageId, url)))
  }, [address, pageId, open, navigate, act])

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
                void close(closing).catch(() => {})
              }}
            >
              {t('close')}
            </Button>
          )}
      </div>

      {error === undefined ? null : <p className={css['error']}>{error}</p>}

      {shot === undefined
        ? <p className={css['empty']}>{t('empty')}</p>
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
              src={`data:image/png;base64,${shot.pngBase64}`}
              alt={shot.title}
              onClick={onFrameClick}
              draggable={false}
            />
          </div>
        )}

      {shot === undefined ? null : <p className={css['status']}>{shot.title}</p>}
    </div>
  )
}
