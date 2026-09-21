/**
 * The live logo's geometry against the brand's own drawings: the ported
 * construction must produce the block X and the word exactly as the brand's
 * `logo-agent.svg` has them (30 and 70 blocks, the rows below).
 */

import { describe, expect, it } from 'vitest'
import { chevronCells, LOGO_COLUMNS, LOGO_ROWS, LOGO_SEQUENCE, wordCells } from '../src/client/live-logo.ts'

/** Render cells as rows of `#` and `.`, to compare with the brand's grid. */
function rows(cells: ReadonlyArray<readonly [number, number]>, width: number, height: number): string[] {
  const grid = Array.from({ length: height }, () => Array<string>(width).fill('.'))
  for (const [x, y] of cells) {
    const row = grid[y]
    if (row !== undefined) row[x] = '#'
  }
  return grid.map(row => row.join(''))
}

describe('live logo geometry', () => {
  it('builds the 9 by 9 mark of logo-agent.svg', () => {
    const mark = chevronCells(9, 2)
    expect(mark).toHaveLength(30)
    expect(rows(mark, 9, 9)).toEqual([
      '#.......#',
      '##.....##',
      '.##...##.',
      '..##.##..',
      '...#.#...',
      '..##.##..',
      '.##...##.',
      '##.....##',
      '#.......#',
    ])
  })

  it('builds the 11 by 11 mark of mark.svg', () => {
    const mark = chevronCells(11, 2)
    expect(mark).toHaveLength(38)
    expect(rows(mark, 11, 11)[5]).toBe('....#.#....')
  })

  it('sets "agent" exactly as logo-agent.svg draws it', () => {
    const word = wordCells('agent')
    expect(word).toHaveLength(70)
    expect(rows(word, 29, 9)).toEqual([
      '.........................#...',
      '.........................#...',
      '.###...####..###..#.##..####.',
      '....#.#...#.#...#.##..#..#...',
      '.####.#...#.#####.#...#..#...',
      '#...#..####.#.....#...#..#..#',
      '.####.....#..###..#...#...##.',
      '......#...#..................',
      '.......###...................',
    ])
  })

  it('keeps the brand sequence and a box wide enough for its longest word', () => {
    expect([...LOGO_SEQUENCE]).toEqual(['launch', 'agent', 'work'])
    expect(LOGO_ROWS).toBe(9)
    const widest = Math.max(...LOGO_SEQUENCE.map(word => Math.max(...wordCells(word).map(cell => cell[0])) + 1))
    expect(11 + widest).toBeLessThanOrEqual(LOGO_COLUMNS)
  })
})
