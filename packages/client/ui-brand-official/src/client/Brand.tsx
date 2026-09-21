import { useEffect, useRef, useState } from 'react'
import type { SidebarBrandMarkOwnerProps } from '@xlaunch/client-ui-sidebar/client'
import { BRAND_INK, XlaunchLockup, XlaunchMark } from './artwork.tsx'
import { LOGO_COLUMNS, LOGO_ROWS, runLiveLogo } from './live-logo.ts'

/**
 * Render the official Xlaunch mark at the size its host surface requests.
 * @param props - Host-supplied mark presentation.
 * @returns the official mark (aria-hidden; the name slot carries the identity).
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <XlaunchMark size={size} />
}

/** Nine grid rows at 18 px: every block lands on whole pixels. */
const NAME_HEIGHT = 18

/**
 * Render the official name: the brand's live logo.
 *
 * The block X keeps its pulse while the word beside it lets go, dips and is
 * rebuilt as the next one: launch, agent, work. The X is the apex brand and
 * carries the accent; the word names a product within it.
 *
 * The still lockup (the X with "agent") is what renders first and what stays
 * where a canvas cannot run; the live logo takes its place once it draws.
 *
 * @returns the brand name (decorative; the product name carries the
 * accessible identity).
 */
export function OfficialBrandName() {
  const host = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const wordInk = useRef<HTMLSpanElement>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    const hostElement = host.current
    const canvasElement = canvas.current
    const wordElement = wordInk.current
    if (hostElement === null || canvasElement === null || wordElement === null) return
    // A canvas that cannot draw (or a runtime without media queries) keeps the still lockup.
    if (typeof window.matchMedia !== 'function' || canvasElement.getContext('2d') === null) return
    setLive(true)
    // The inks are CSS `light-dark()` pairs; the computed colour is the one the
    // current colour scheme selects, which a canvas can paint with.
    return runLiveLogo(canvasElement, hostElement, () => ({
      block: getComputedStyle(hostElement).color,
      word: getComputedStyle(wordElement).color,
    }))
  }, [])

  return (
    <span
      ref={host}
      aria-hidden="true"
      style={{
        display: 'block',
        position: 'relative',
        width: NAME_HEIGHT * (LOGO_COLUMNS / LOGO_ROWS),
        height: NAME_HEIGHT,
        color: BRAND_INK.accent,
      }}
    >
      <span ref={wordInk} style={{ display: 'none', color: BRAND_INK.word }} />
      <span style={{ display: live ? 'none' : 'block' }}>
        <XlaunchLockup height={NAME_HEIGHT} />
      </span>
      <canvas
        ref={canvas}
        style={{ display: live ? 'block' : 'none', position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
    </span>
  )
}
