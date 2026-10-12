import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { HeroBrandMarkOwnerProps } from '@xlaunch/client-ui-conversation/client'
import type { SidebarBrandMarkOwnerProps } from '@xlaunch/client-ui-sidebar/client'
import { BRAND_INK, XlaunchMark, XlaunchWord } from './artwork.tsx'
import type { LogoPart } from './live-logo.ts'
import { LOGO_BOX, runLiveLogo } from './live-logo.ts'

/**
 * A live piece of the brand: the still artwork first, the canvas once it
 * draws.
 *
 * The mark and the word are separate canvases rather than one lockup, because
 * the surfaces that carry the brand already place the mark themselves — the
 * sidebar's rail button is the mark, and the hero leads its headline with it.
 * Drawing a lockup into the slot beside one of those would put a second X on
 * the screen. Both canvases take their wave from the timestamp, so they stay
 * in step with no clock between them.
 *
 * @param props.part - which piece this host draws.
 * @param props.height - rendered height in CSS pixels; the width follows the
 *   part's grid, so the canvas and the still artwork fill the same box.
 * @param props.still - the artwork drawn until the canvas is live, and kept
 *   where a canvas cannot run at all.
 * @returns the brand piece (decorative; the product name carries the
 *   accessible identity).
 */
function LiveBrand({ part, height, still }: { part: LogoPart; height: number; still: ReactNode }) {
  const host = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const wordInk = useRef<HTMLSpanElement>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    const hostElement = host.current
    const canvasElement = canvas.current
    const wordElement = wordInk.current
    if (hostElement === null || canvasElement === null || wordElement === null) return
    // A canvas that cannot draw (or a runtime without media queries) keeps the still artwork.
    if (typeof window.matchMedia !== 'function' || canvasElement.getContext('2d') === null) return
    setLive(true)
    // The inks are CSS `light-dark()` pairs; the computed colour is the one the
    // current colour scheme selects, which a canvas can paint with.
    return runLiveLogo(canvasElement, hostElement, () => ({
      block: getComputedStyle(hostElement).color,
      word: getComputedStyle(wordElement).color,
    }), part)
  }, [part])

  const box = LOGO_BOX[part]
  return (
    <span
      ref={host}
      aria-hidden="true"
      style={{
        display: 'block',
        position: 'relative',
        width: height * (box.columns / box.rows),
        height,
        color: BRAND_INK.accent,
      }}
    >
      <span ref={wordInk} style={{ display: 'none', color: BRAND_INK.word }} />
      <span style={{ display: live ? 'none' : 'block' }}>{still}</span>
      <canvas
        ref={canvas}
        style={{ display: live ? 'block' : 'none', position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
    </span>
  )
}

/**
 * Render the official Xlaunch mark at the size its host surface requests.
 *
 * The block X keeps a brightness wave running along its arms: the same pulse
 * on the rail, in the expanded sidebar and at the head of the hero, so the
 * mark reads as one living thing wherever it stands.
 *
 * @param props - Host-supplied mark presentation.
 * @returns the official mark (aria-hidden; the name slot carries the identity).
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <LiveBrand part="mark" height={size} still={<XlaunchMark size={size} />} />
}

/**
 * Render the official name beside the mark: the brand's live word.
 *
 * The word lets go, dips and is rebuilt as the next one — launch, agent,
 * work — while the mark beside it holds its pulse. The X is the apex brand;
 * the word names a product within it, so only one of them is ever drawn here.
 *
 * @returns the brand name (decorative; the product name carries the
 * accessible identity).
 */
export function OfficialBrandName() {
  // The readable product name, set in the word ink. The live block word
  // ("agent" drawn in the mark's grid) is decorative and illegible at sidebar
  // sizes — a person must read "Xlaunch" where the product names itself.
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        fontSize: '17px',
        fontWeight: 600,
        letterSpacing: '0.04em',
        lineHeight: '24px',
        whiteSpace: 'nowrap',
        color: BRAND_INK.word,
      }}
    >
      Xlaunch
    </span>
  )
}

/**
 * Render the hero's mark, at the size the conversation hero asks for.
 * @param props - Host-supplied mark presentation.
 * @returns the official mark, pulsing as it does in the sidebar.
 */
export function OfficialHeroMark({ size }: HeroBrandMarkOwnerProps) {
  return <LiveBrand part="mark" height={size} still={<XlaunchMark size={size} />} />
}

/** The hero headline is set at 26 px; the word's letters meet it at 36. */
const HERO_NAME_HEIGHT = 36

/**
 * Render the hero's name: the same live word the sidebar carries, at the
 * headline's scale.
 *
 * This is the first thing an empty session shows, so it is the brand and not
 * a description of it.
 *
 * @returns the brand name (decorative; the hero's accessible name is unchanged).
 */
export function OfficialHeroName() {
  return <LiveBrand part="word" height={HERO_NAME_HEIGHT} still={<XlaunchWord height={HERO_NAME_HEIGHT} />} />
}
