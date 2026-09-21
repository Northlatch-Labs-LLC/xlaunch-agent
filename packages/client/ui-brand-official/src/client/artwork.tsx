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
 * Every shape sits on the brand's grid: one cell is 10 units, and a block
 * fills 8.4 of them from an 0.8 inset. The rows below are that grid, one
 * character per cell, so the drawing can be read and checked against the
 * brand's `mark.svg` and `logo-agent.svg`.
 *
 * @module @xlaunch/client-ui-brand-official/artwork
 */

/** One grid cell, the block inside it, and the block's inset. */
const CELL = 10
const BLOCK = 8.4
const INSET = 0.8

/** The block X alone, 11 by 11 cells (`mark.svg`). */
const MARK_ROWS = [
  '#.........#',
  '##.......##',
  '.##.....##.',
  '..##...##..',
  '...##.##...',
  '....#.#....',
  '...##.##...',
  '..##...##..',
  '.##.....##.',
  '##.......##',
  '#.........#',
] as const

/** The lockup's X, 9 by 9 cells (`logo-agent.svg`). */
const LOCKUP_X_ROWS = [
  '#.......#',
  '##.....##',
  '.##...##.',
  '..##.##..',
  '...#.#...',
  '..##.##..',
  '.##...##.',
  '##.....##',
  '#.......#',
] as const

/** "agent" in the lockup, starting at column 11 (`logo-agent.svg`). */
const LOCKUP_WORD_ROWS = [
  '.........................#...',
  '.........................#...',
  '.###...####..###..#.##..####.',
  '....#.#...#.#...#.##..#..#...',
  '.####.#...#.#####.#...#..#...',
  '#...#..####.#.....#...#..#..#',
  '.####.....#..###..#...#...##.',
  '......#...#..................',
  '.......###...................',
] as const
const LOCKUP_WORD_COLUMN = 11

/** The lockup's native box: 40 cells wide, 9 tall. */
const LOCKUP_BOX = { width: 40 * CELL, height: 9 * CELL }

/**
 * The word's own box: the columns the live logo reserves for it, so the still
 * word and the canvas that replaces it occupy the same width. "launch" is the
 * longest of the three and sets it.
 */
const WORD_BOX = { width: 35 * CELL, height: 9 * CELL }

/** Brand palette: first value on light surfaces, second on dark. */
export const BRAND_INK = {
  accent: 'light-dark(#1a7d48, #45c580)',
  word: 'light-dark(#0a0f0c, #e4ece8)',
}

/**
 * Turn grid rows into one SVG path of blocks.
 * @param rows - the grid, `#` for a filled cell.
 * @param column - the grid column the first character sits in.
 * @returns the path data.
 */
function blocks(rows: readonly string[], column = 0): string {
  const parts: string[] = []
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] !== '#') continue
      parts.push(`M${String((column + x) * CELL + INSET)} ${String(y * CELL + INSET)}h${String(BLOCK)}v${String(BLOCK)}h-${String(BLOCK)}z`)
    }
  })
  return parts.join('')
}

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
