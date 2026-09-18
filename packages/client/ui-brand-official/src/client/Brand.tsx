import type { SidebarBrandMarkOwnerProps } from '@xlaunch/client-ui-sidebar/client'

/** The Xlaunch accent the mark is filled with when the theme token is absent. */
const MARK_FILL = 'var(--xl-static-brand-500, #6D28D9)'

/** Native viewBox of the wordmark (width and height in user units). */
const WORDMARK_VIEWBOX = { width: 72, height: 24 }

/**
 * Monoline "Xlaunch" letterforms on a 24-unit grid: cap height 4–18, x-height
 * 8–18, drawn as strokes so the wordmark inherits `currentColor` like every
 * other sidebar glyph and ships no font or raster asset.
 */
const WORDMARK_PATH = [
  'M1.5 4.5 13.5 18 M13.5 4.5 1.5 18',
  'M17.5 3 V18',
  'M22 8 v6.5 a4 4 0 0 0 8 0 V8',
  'M35 18 V8 m0 4 a4 4 0 0 1 8 0 v6',
  'M57.5 9.5 a5 5 0 1 0 0 7',
  'M62 18 V3 m0 9 a4 4 0 0 1 8 0 v6',
].join(' ')

/**
 * Render the official mark — a rounded square in the Xlaunch accent carrying a
 * white X — at the size its host surface requests.
 * @param props - Host-supplied mark presentation.
 * @returns the official mark svg (aria-hidden; the name slot carries the identity).
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill={MARK_FILL} />
      <path d="M7.5 7.5 16.5 16.5 M16.5 7.5 7.5 16.5" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Render the official name artwork without its independently slotted mark.
 * @returns the "Xlaunch" wordmark svg (aria-hidden decorative brand art).
 */
export function OfficialBrandName() {
  return (
    <svg
      width={WORDMARK_VIEWBOX.width}
      height={WORDMARK_VIEWBOX.height}
      viewBox={`0 0 ${WORDMARK_VIEWBOX.width} ${WORDMARK_VIEWBOX.height}`}
      fill="none"
      aria-hidden="true"
    >
      <path d={WORDMARK_PATH} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
