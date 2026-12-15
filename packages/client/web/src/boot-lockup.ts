/**
 * The Xlaunch lockup for the boot page, drawn with plain DOM. The kernel runs
 * before any plugin, so it cannot import the brand package; it carries the
 * brand's grid rows itself, and `tests/boot-lockup.client.spec.ts` holds this
 * copy equal to `@xlaunch/client-ui-brand-official/src/client/lockup.ts`.
 * @module @xlaunch/client-web/src/boot-lockup
 */

/* jscpd:ignore-start -- boot-lockup runs pre-plugin so it cannot import ui-brand-official; parity test enforces identity. */
/** Grid cell size in SVG units. */
export const CELL = 10
/** Filled block side length inside each cell. */
export const BLOCK = 8.4
/** Inset margin around each filled block. */
export const INSET = 0.8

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
/* jscpd:ignore-end */

const SVG = 'http://www.w3.org/2000/svg'

/**
 * Build the lockup as an SVG element. The two paths carry class names so the
 * boot stylesheet colours them: the X in the brand accent, the word in the
 * label colour of the current theme.
 * @param className - the class the boot stylesheet sizes the drawing by.
 * @param classes - the class names for the X and the word paths.
 * @returns the lockup, labelled for assistive technology.
 */
export function lockupSvg(className: string | undefined, classes: { x: string | undefined; word: string | undefined }): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${String(LOCKUP_BOX.width)} ${String(LOCKUP_BOX.height)}`)
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', 'Xlaunch agent')
  svg.setAttribute('class', className ?? '')
  const x = document.createElementNS(SVG, 'path')
  x.setAttribute('d', blocks(LOCKUP_X_ROWS))
  x.setAttribute('class', classes.x ?? '')
  const word = document.createElementNS(SVG, 'path')
  word.setAttribute('d', blocks(LOCKUP_WORD_ROWS, LOCKUP_WORD_COLUMN))
  word.setAttribute('class', classes.word ?? '')
  svg.append(x, word)
  return svg
}
