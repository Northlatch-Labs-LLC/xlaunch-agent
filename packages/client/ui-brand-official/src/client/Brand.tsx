import type { SidebarBrandMarkOwnerProps } from '@xlaunch/client-ui-sidebar/client'
import { XLAUNCH_MARK_DATA_URI } from './mark.ts'

/** Native viewBox of the wordmark (width and height in user units). */
const WORDMARK_VIEWBOX = { width: 78, height: 24 }

/**
 * Monoline "Xlaunch" letterforms on a 24-unit grid: cap height 4–18, x-height
 * 8–18, drawn as strokes so the wordmark inherits `currentColor` like every
 * other sidebar glyph and ships no font or raster asset.
 *
 * Seven glyphs, one per letter, on a regular 12-unit advance. The count is the
 * thing to check when editing: X-l-a-u-n-c-h.
 */
const WORDMARK_PATH = [
  // X — the only capital, drawn to cap height.
  'M1.5 4.5 13.5 18 M13.5 4.5 1.5 18',
  // l — full ascender.
  'M17.5 3 V18',
  // a — single-storey: closed bowl plus its own short stem.
  'M29.5 14.5 a3.5 3.5 0 1 0 -7 0 a3.5 3.5 0 1 0 7 0 M29.5 11 V18',
  // u — two stems joined by a bowl at the baseline.
  'M34 8 v6.5 a4 4 0 0 0 8 0 V8',
  // n — stem plus a shoulder.
  'M46 18 V8 m0 4 a4 4 0 0 1 8 0 v6',
  // c — an open bowl, fitted 2 units tighter than the flat-sided letters:
  // a round glyph set on the same advance reads as a word space.
  'M64 11 a4 4 0 1 0 0 7',
  // h — ascender plus a shoulder.
  'M68 18 V3 m0 9 a4 4 0 0 1 8 0 v6',
].join(' ')

/**
 * Render the official Xlaunch mark at the size its host surface requests. The
 * artwork ships as a transparent raster so every surface — sidebar, hero, app
 * icon — shows the same mark rather than a redrawn approximation.
 * @param props - Host-supplied mark presentation.
 * @returns the official mark (aria-hidden; the name slot carries the identity).
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return (
    <img
      src={XLAUNCH_MARK_DATA_URI}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{ display: 'block', objectFit: 'contain' }}
    />
  )
}

/**
 * Render the official name lockup: the "Xlaunch" wordmark with "Agent" set
 * beside it.
 *
 * Xlaunch is the apex brand and carries the artwork; Agent names this one
 * product within it and is deliberately subordinate — smaller, lighter, and
 * never redrawn as artwork, so a sibling product reuses the same wordmark with
 * its own word.
 *
 * @returns the brand lockup (the svg is decorative; the product name carries
 * the accessible identity).
 */
export function OfficialBrandName() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '6px' }}>
      <svg
        width={WORDMARK_VIEWBOX.width}
        height={WORDMARK_VIEWBOX.height}
        viewBox={`0 0 ${WORDMARK_VIEWBOX.width} ${WORDMARK_VIEWBOX.height}`}
        fill="none"
        aria-hidden="true"
        style={{ display: 'block' }}
      >
        <path d={WORDMARK_PATH} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span
        style={{
          fontSize: '12px',
          fontWeight: 500,
          letterSpacing: '0.02em',
          opacity: 0.62,
          whiteSpace: 'nowrap',
        }}
      >
        Agent
      </span>
    </span>
  )
}
