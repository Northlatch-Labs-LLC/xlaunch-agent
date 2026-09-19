/**
 * The Xlaunch artwork, drawn inline from the brand's vector sources.
 *
 * Inline rather than an image file for two reasons. The client bundles are
 * built from the TypeScript output, which copies no asset files. And the brand
 * ships two palettes — deep green for light surfaces, mint for dark — which an
 * inline SVG can carry in one drawing through CSS `light-dark()`, following the
 * `color-scheme` the theme service sets on the document.
 *
 * @module @xlaunch/client-ui-brand-official/artwork
 */

import { useId } from 'react'

/** The X glyph shared by the mark and the wordmark, in a 78×100 box. */
const X_GLYPH = 'M0 0 28 0 78 100 50 100 Z M50 0 78 0 28 100 0 100 Z'

/** "XLAUNCH" in the brand's geometric capitals, in a 634×100 box. */
const WORD_XLAUNCH = [
  X_GLYPH,
  'M96 0 126 0 126 72 164 72 164 92 156 100 96 100 Z',
  'M182 100 206 0 236 0 210 100 Z M208 0 238 0 262 100 234 100 Z M204 76 240 76 240 94 204 94 Z',
  'M280 0 308 0 308 76 330 76 330 0 358 0 358 92 350 100 288 100 280 92 Z',
  'M376 0 406 0 406 100 376 100 Z M422 0 452 0 452 100 422 100 Z M376 0 406 0 452 74 452 100 Z',
  'M470 0 500 0 500 100 470 100 Z M470 0 528 0 540 12 540 28 470 28 Z M470 72 540 72 540 88 528 100 470 100 Z',
  'M558 0 588 0 588 100 558 100 Z M604 0 634 0 634 100 604 100 Z M558 36 634 36 634 64 558 64 Z',
].join(' ')

/** "AGENT" as set inside the lockup's pill, in a 436×100 box. */
const WORD_AGENT = [
  'M0 100 24 0 54 0 28 100 Z M26 0 56 0 80 100 52 100 Z M22 76 58 76 58 94 22 94 Z',
  'M98 0 128 0 128 100 98 100 Z M98 0 160 0 172 12 172 28 98 28 Z M98 72 172 72 172 100 98 100 Z M142 40 172 40 172 100 142 100 Z M128 40 172 40 172 56 128 56 Z',
  'M190 0 220 0 220 100 190 100 Z M190 0 254 0 254 28 190 28 Z M190 42 242 42 242 58 190 58 Z M190 72 254 72 254 100 190 100 Z',
  'M272 0 302 0 302 100 272 100 Z M318 0 348 0 348 100 318 100 Z M272 0 302 0 348 74 348 100 Z',
  'M366 0 436 0 436 28 366 28 Z M386 0 416 0 416 100 386 100 Z',
].join(' ')

/** Brand palette: first value on light surfaces, second on dark. */
const INK = {
  wordFrom: 'light-dark(#12A267, #B2FFDC)',
  wordTo: 'light-dark(#05543A, #0FA968)',
  barFrom: 'light-dark(#0E8C58, #2BD692)',
  barTo: 'light-dark(#064930, #0B8F58)',
  node: 'light-dark(#0A6B44, #7DFFC0)',
  onBar: 'light-dark(#F2FBF6, #06170E)',
}

/** Native box of the lockup once the source's outer padding is cropped away. */
const LOCKUP_BOX = { x: 60, y: 95, width: 1369.32, height: 150 }

/**
 * Draw the Xlaunch mark: the X with its four corner nodes.
 * @param props - `size` is the rendered edge length in CSS pixels.
 * @returns the decorative mark.
 */
export function XlaunchMark({ size }: { size: number }) {
  const gradient = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: INK.wordFrom }} />
          <stop offset="1" style={{ stopColor: INK.wordTo }} />
        </linearGradient>
      </defs>
      <g transform="translate(150.7 127) scale(2.7)">
        <path d={X_GLYPH} fill={`url(#${gradient})`} />
      </g>
      <circle cx="152.86" cy="91.36" r="13" style={{ fill: INK.node }} />
      <circle cx="359.14" cy="91.36" r="13" style={{ fill: INK.node }} />
      <circle cx="152.86" cy="432.64" r="13" style={{ fill: INK.node }} />
      <circle cx="359.14" cy="432.64" r="13" style={{ fill: INK.node }} />
    </svg>
  )
}

/**
 * Draw the horizontal lockup: "XLAUNCH" with "AGENT" in its pill.
 * @param props - `height` is the rendered height in CSS pixels; width follows.
 * @returns the decorative lockup.
 */
export function XlaunchLockup({ height }: { height: number }) {
  const word = useId()
  const bar = useId()
  const width = height * (LOCKUP_BOX.width / LOCKUP_BOX.height)
  return (
    <svg
      width={width}
      height={height}
      viewBox={`${LOCKUP_BOX.x} ${LOCKUP_BOX.y} ${LOCKUP_BOX.width} ${LOCKUP_BOX.height}`}
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <defs>
        <linearGradient id={word} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: INK.wordFrom }} />
          <stop offset="1" style={{ stopColor: INK.wordTo }} />
        </linearGradient>
        <linearGradient id={bar} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: INK.barFrom }} />
          <stop offset="1" style={{ stopColor: INK.barTo }} />
        </linearGradient>
      </defs>
      <g transform="translate(60 95) scale(1.5)">
        <path d={WORD_XLAUNCH} fill={`url(#${word})`} />
      </g>
      <rect x="1055" y="127" width="374.32" height="118" rx="22" fill={`url(#${bar})`} />
      <g transform="translate(1107 155) scale(0.62)">
        <path d={WORD_AGENT} style={{ fill: INK.onBar }} />
      </g>
    </svg>
  )
}
