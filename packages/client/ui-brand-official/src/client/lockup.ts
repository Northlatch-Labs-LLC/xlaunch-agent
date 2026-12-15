/**
 * The Xlaunch grid and the two block drawings every surface shares: the X
 * mark and the "agent" lockup. Framework-free so the Web kernel's boot page,
 * which runs before React arrives, can draw the same lockup.
 *
 * Every shape sits on the brand's grid: one cell is 10 units, and a block
 * fills 8.4 of them from an 0.8 inset. The rows below are that grid, one
 * character per cell, so the drawing can be read and checked against the
 * brand's `mark.svg` and `logo-agent.svg`.
 *
 * @module @xlaunch/client-ui-brand-official/lockup
 */

/** Grid cell size in SVG units. */
export const CELL = 10
/** Filled block side length inside each cell. */
export const BLOCK = 8.4
/** Inset margin around each filled block. */
export const INSET = 0.8

/** The block X alone, 11 by 11 cells (`mark.svg`). */
export const MARK_ROWS = [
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
export const LOCKUP_X_ROWS = [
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
export const LOCKUP_WORD_ROWS = [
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
/** Starting grid column for the lockup word glyphs. */
export const LOCKUP_WORD_COLUMN = 11

/** The lockup's native box: 40 cells wide, 9 tall. */
export const LOCKUP_BOX = { width: 40 * CELL, height: 9 * CELL }

/**
 * The word's own box: the columns the live logo reserves for it, so the still
 * word and the canvas that replaces it occupy the same width. "launch" is the
 * longest of the three and sets it.
 */
export const WORD_BOX = { width: 35 * CELL, height: 9 * CELL }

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
export function blocks(rows: readonly string[], column = 0): string {
  const parts: string[] = []
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] !== '#') continue
      parts.push(`M${String((column + x) * CELL + INSET)} ${String(y * CELL + INSET)}h${String(BLOCK)}v${String(BLOCK)}h-${String(BLOCK)}z`)
    }
  })
  return parts.join('')
}
