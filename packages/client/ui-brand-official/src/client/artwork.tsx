/**
 * The Xlaunch artwork: the block X, and the X with "agent" set in the same
 * blocks, drawn inline from the brand's vector sources.
 *
 * Inline rather than an image file for two reasons. The client bundles are
 * built from the TypeScript output, which copies no asset files. And the brand
 * ships two palettes, one for dark surfaces and one for light, which an inline
 * SVG can carry in one drawing through CSS `light-dark()`, following the
 * `color-scheme` the theme service sets on the document.
 *
 * The grid, the rows and the palette live in `lockup.ts`, shared with the Web
 * kernel's boot page.
 *
 * @module @xlaunch/client-ui-brand-official/artwork
 */
import { BRAND_INK, CELL, LOCKUP_BOX, LOCKUP_WORD_COLUMN, LOCKUP_WORD_ROWS, LOCKUP_X_ROWS, MARK_ROWS, WORD_BOX, blocks } from './lockup.ts'

export { BRAND_INK }

const MARK_PATH = blocks(MARK_ROWS)
const LOCKUP_X_PATH = blocks(LOCKUP_X_ROWS)
const LOCKUP_WORD_PATH = blocks(LOCKUP_WORD_ROWS, LOCKUP_WORD_COLUMN)
const WORD_PATH = blocks(LOCKUP_WORD_ROWS)

/**
 * Draw the Xlaunch mark: the block X.
 * @param props - `size` is the rendered edge length in CSS pixels.
 * @returns the decorative mark.
 */
export function XlaunchMark({ size }: { size: number }) {
  const edge = MARK_ROWS.length * CELL
  return (
    <svg width={size} height={size} viewBox={`0 0 ${String(edge)} ${String(edge)}`} aria-hidden="true" style={{ display: 'block' }}>
      <path d={MARK_PATH} style={{ fill: BRAND_INK.accent }} />
    </svg>
  )
}

/**
 * Draw the horizontal lockup: the block X with "agent" set beside it.
 * @param props - `height` is the rendered height in CSS pixels; width follows.
 * @returns the decorative lockup.
 */
export function XlaunchLockup({ height }: { height: number }) {
  const width = height * (LOCKUP_BOX.width / LOCKUP_BOX.height)
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${String(LOCKUP_BOX.width)} ${String(LOCKUP_BOX.height)}`}
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <path d={LOCKUP_X_PATH} style={{ fill: BRAND_INK.accent }} />
      <path d={LOCKUP_WORD_PATH} style={{ fill: BRAND_INK.word }} />
    </svg>
  )
}

/**
 * Draw the product word alone, in the lockup's blocks: what a surface shows
 * where the mark already stands beside it.
 * @param props - `height` is the rendered height in CSS pixels; width follows.
 * @returns the decorative word.
 */
export function XlaunchWord({ height }: { height: number }) {
  const width = height * (WORD_BOX.width / WORD_BOX.height)
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${String(WORD_BOX.width)} ${String(WORD_BOX.height)}`}
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <path d={WORD_PATH} style={{ fill: BRAND_INK.word }} />
    </svg>
  )
}
