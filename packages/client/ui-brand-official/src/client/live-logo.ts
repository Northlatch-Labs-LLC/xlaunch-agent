/**
 * The Xlaunch live logo: a faithful port of the `Logo` piece of the brand's
 * `live-logo/blocks.js`.
 *
 * The block X is the capital and keeps a brightness wave running along its
 * arms. The rest of the name is set in the same blocks. Every so often the
 * letters let go, dip below the baseline, and come back up as the next word:
 * launch, agent, work, and round again. The grid, the letter faces, the motion
 * curve and every timing below are the brand's own numbers, unchanged.
 *
 * The brand's rules hold here too: nothing animates under
 * `prefers-reduced-motion` (the finished first word is drawn instead), nothing
 * runs while the logo is off screen or the tab is hidden, and nothing makes a
 * network request.
 *
 * @module @xlaunch/client-ui-brand-official/live-logo
 */

/** The brand's word sequence. */
export const LOGO_SEQUENCE = ['launch', 'agent', 'work'] as const

/** Grid rows: the X is a 9 by 9 mark, letters are 5 by 9 with the descender. */
export const LOGO_ROWS = 9
/** The word starts one column after the X's 9 columns and a gap. */
const WORD_COLUMN = 11
/** Columns the widest word needs: 11 + "launch" (6 letters, 5 wide, 1 apart). */
export const LOGO_COLUMNS = WORD_COLUMN + 6 * 6 - 1

/**
 * Which piece of the brand a canvas draws.
 *
 * The X and the word are one drawing, but they are not always in one place: a
 * surface that already carries the mark (the sidebar's rail button, the hero's
 * mark slot) must not be given a second one beside the word. Both pieces read
 * the same clock — the wave is a function of the timestamp, not of a counter —
 * so two canvases run in step without sharing anything.
 */
export type LogoPart = 'lockup' | 'mark' | 'word'

/** The grid each part is drawn on, in cells. */
export const LOGO_BOX = {
  /** The X with the word beside it. */
  lockup: { rows: LOGO_ROWS, columns: LOGO_COLUMNS, markEdge: 9, wordColumn: WORD_COLUMN },
  /** The X alone, on the wider grid of the brand's `mark.svg`. */
  mark: { rows: 11, columns: 11, markEdge: 11, wordColumn: 0 },
  /** The word alone, from column 0. */
  word: { rows: LOGO_ROWS, columns: LOGO_COLUMNS - WORD_COLUMN, markEdge: 0, wordColumn: 0 },
} as const satisfies Record<LogoPart, { rows: number; columns: number; markEdge: number; wordColumn: number }>

/** 5 by 9 letter faces; rows 7 and 8 hold the descender on g. */
const FACE: Readonly<Record<string, string>> = {
  L: 'X....X....X....X....X....X....XXXXX..........',
  a: '...........XXX.....X.XXXXX...X.XXXX..........',
  u: '..........X...XX...XX...XX..XX.XX.X..........',
  n: '..........X.XX.XX..XX...XX...XX...X..........',
  c: '...........XXX.X...XX....X...X.XXX...........',
  h: 'X....X....X.XX.XX..XX...XX...XX...X..........',
  g: '...........XXXXX...XX...X.XXXX....XX...X.XXX.',
  e: '...........XXX.X...XXXXXXX.....XXX...........',
  t: '.X....X...XXXX..X....X....X..X..XX...........',
  w: '..........X...XX...XX.X.XXX.XXX...X..........',
  o: '...........XXX.X...XX...XX...X.XXX...........',
  r: '..........X.XX.XX..XX....X....X..............',
  k: 'X....X....X..X.X.X..XX...X.X..X..X...........',
  x: '..........X...X.X.X...X...X.X.X...X..........',
  s: '...........XXXXX.....XXX.....XXXXX...........',
  i: '..X........XX....X....X....X...XXX...........',
  p: '..........XXXX.X...XX...XX...XXXXX.X....X....',
  d: '....X....X.XXXXX...XX...XX...X.XXXX..........',
  l: '.XX....X....X....X....X....X...XXX...........',
}

type Cell = readonly [number, number]

/**
 * Two chevrons on an n by n grid, arms `thick` blocks thick, the centre column
 * always empty: the construction of the mark.
 * @param n - grid edge.
 * @param thick - arm thickness in blocks.
 * @returns the filled cells.
 */
export function chevronCells(n: number, thick: number): Cell[] {
  const seam = (n - 1) >> 1
  const seen = new Set<string>()
  const out: Cell[] = []
  const add = (x: number, y: number): void => {
    const key = `${String(x)},${String(y)}`
    if (seen.has(key)) return
    seen.add(key)
    out.push([x, y])
  }
  for (let k = 0; k < seam; k += 1) {
    for (let j = 0; j < thick; j += 1) {
      add(k, k + j)
      add(k, n - 1 - k - j)
      add(n - 1 - k, k + j)
      add(n - 1 - k, n - 1 - k - j)
    }
  }
  return out
}

/**
 * The cells of a word set in the letter faces, six columns a letter.
 * @param word - the word to set.
 * @returns the filled cells, from column 0.
 */
export function wordCells(word: string): Cell[] {
  const out: Cell[] = []
  let x0 = 0
  for (const letter of word) {
    const face = FACE[letter]
    if (face !== undefined) {
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 5; c += 1) if (face.charAt(r * 5 + c) === 'X') out.push([x0 + c, r])
      }
    }
    x0 += 6
  }
  return out
}

/** One block of the word: where it is, where it came from, where it is going. */
interface Block {
  x: number
  y: number
  fx: number
  fy: number
  tx: number
  ty: number
  /** Progress of the move, 0 to 1. */
  t: number
  /** Delay before the move starts, in ms. */
  d: number
  /** Opacity. */
  a: number
  /** Whether the block belongs to the next word, or falls away. */
  keep: boolean
}

/** The two inks the logo is drawn in, as canvas colours. */
export interface LogoInk { block: string; word: string }

/**
 * Run the live logo on a canvas.
 * @param canvas - the canvas to draw on; it is sized to `host`.
 * @param host - the element whose box the logo fills.
 * @param ink - reads the current inks; called at every layout, so a theme
 *   change is picked up.
 * @param part - which piece to draw; the default is the whole lockup.
 * @returns stop: ends the animation and releases every listener.
 */
export function runLiveLogo(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  ink: () => LogoInk,
  part: LogoPart = 'lockup',
): () => void {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  const box = LOGO_BOX[part]
  const drawsWord = part !== 'mark'
  const mark = box.markEdge === 0 ? [] : chevronCells(box.markEdge, 2)
  // The wave runs from each arm's tip to the seam, so its phase is the
  // distance to the nearer edge over half the grid — the same shape at 9 or 11.
  const reach = (box.markEdge - 1) / 2
  const phase = mark.map(cell => Math.min(cell[0], box.markEdge - 1 - cell[0]) / reach)
  const wordAt = (word: string): Cell[] => wordCells(word).map(cell => [cell[0] + box.wordColumn, cell[1]] as const)
  const resting = (cell: Cell): Block => ({
    x: cell[0], y: cell[1], fx: cell[0], fy: cell[1], tx: cell[0], ty: cell[1], t: 1, d: 0, a: 1, keep: true,
  })

  let stage = 0
  let blocks: Block[] = drawsWord ? wordAt(LOGO_SEQUENCE[0]).map(resting) : []
  let state: 'hold' | 'move' = 'hold'
  let until = 5200 + Math.random() * 1800
  let clock = 0
  let still = false
  let width = 8
  let height = 8
  let cell = 1
  let colours = ink()
  let context: CanvasRenderingContext2D | null = null
  let frame = 0
  let last = 0
  let onScreen = true

  const layout = (): void => {
    const seat = host.getBoundingClientRect()
    width = Math.max(8, Math.round(seat.width))
    height = Math.max(8, Math.round(seat.height))
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context = canvas.getContext('2d')
    context?.setTransform(ratio, 0, 0, ratio, 0, 0)
    cell = height / box.rows
    colours = ink()
  }

  const draw = (now: number): void => {
    const g = context
    if (g === null) return
    const size = Math.max(1, cell * 0.84)
    const inset = (cell - size) / 2
    const seconds = now / 1000
    g.clearRect(0, 0, width, height)
    g.save()
    g.beginPath()
    g.rect(0, 0, width, height)
    g.clip()
    g.fillStyle = colours.block
    mark.forEach((at, index) => {
      g.globalAlpha = still
        ? 1
        : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (seconds / 2.6 - (phase[index] ?? 0) * 0.85)))
      g.fillRect(at[0] * cell + inset, at[1] * cell + inset, size, size)
    })
    g.fillStyle = colours.word
    for (const block of blocks) {
      g.globalAlpha = block.a
      g.fillRect(block.x * cell + inset, block.y * cell + inset, size, size)
    }
    g.globalAlpha = 1
    g.restore()
  }

  /** Let the letters go: pair each current block with one of the next word. */
  const morph = (): void => {
    stage += 1
    const next = wordAt(LOGO_SEQUENCE[stage % LOGO_SEQUENCE.length] ?? LOGO_SEQUENCE[0])
    const current = blocks.filter(block => block.a > 0).sort((p, q) => p.x - q.x || p.y - q.y)
    next.sort((p, q) => p[0] - q[0] || p[1] - q[1])
    const count = Math.max(current.length, next.length)
    const out: Block[] = []
    for (let i = 0; i < count; i += 1) {
      const from = current[Math.floor(i * current.length / count)] ?? current[current.length - 1]
      if (from === undefined) continue
      const to = next[i]
      // Extra blocks fall away; missing ones rise from below the baseline.
      out.push({
        fx: from.x, fy: from.y, x: from.x, y: from.y,
        tx: to === undefined ? from.x : to[0],
        ty: to === undefined ? 12 : to[1],
        keep: to !== undefined,
        t: 0,
        d: (from.x - box.wordColumn) * 22 + Math.random() * 120,
        a: 1,
      })
    }
    blocks = out
    state = 'move'
  }

  const step = (dt: number): void => {
    still = false
    // The mark alone has nothing to rebuild: its wave is drawn from the clock.
    if (!drawsWord) return
    clock += dt
    if (state === 'hold') {
      if (clock > until) {
        clock = 0
        morph()
      }
      return
    }
    let moving = 0
    for (const block of blocks) {
      if (block.d > 0) {
        block.d -= dt
        moving += 1
        continue
      }
      if (block.t < 1) {
        block.t = Math.min(1, block.t + dt / 900)
        moving += 1
        const e = block.t
        // Fall first, then come back up: a dip below the baseline between the
        // two words, so each letter is seen to let go and be rebuilt.
        const dip = Math.sin(Math.PI * e) * 5.5
        block.x = block.fx + (block.tx - block.fx) * (e * e * (3 - 2 * e))
        block.y = block.fy + (block.ty - block.fy) * e + dip
        if (!block.keep) block.a = 1 - e
      }
    }
    if (moving === 0) {
      blocks = blocks.filter(block => block.keep)
      state = 'hold'
      clock = 0
      until = stage % LOGO_SEQUENCE.length === 0 ? 9000 : 3800
    }
  }

  /** The still frame: the current word, finished. */
  const finish = (): void => {
    for (const block of blocks) {
      block.x = block.tx
      block.y = block.ty
      block.t = 1
      block.a = block.keep ? 1 : 0
    }
    blocks = blocks.filter(block => block.keep)
    state = 'hold'
    still = true
  }

  const loop = (now: number): void => {
    frame = 0
    if (!onScreen || document.hidden || reduce.matches) {
      last = 0
      return
    }
    const dt = Math.min(48, now - (last || now))
    last = now
    step(dt)
    draw(now)
    frame = requestAnimationFrame(loop)
  }

  const wake = (): void => {
    if (reduce.matches) {
      finish()
      draw(0)
      return
    }
    if (frame === 0 && !document.hidden && onScreen) frame = requestAnimationFrame(loop)
  }

  const relayout = (): void => {
    layout()
    draw(0)
    wake()
  }

  layout()
  draw(0)

  const observer = typeof IntersectionObserver === 'undefined'
    ? undefined
    : new IntersectionObserver((entries) => {
      for (const entry of entries) onScreen = entry.isIntersecting
      wake()
    }, { threshold: 0.15 })
  observer?.observe(host)
  const resized = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(relayout)
  resized?.observe(host)
  // The theme service changes the document's colour scheme; the inks follow.
  const themed = new MutationObserver(relayout)
  themed.observe(document.documentElement, { attributes: true })
  document.addEventListener('visibilitychange', wake)
  reduce.addEventListener('change', relayout)
  wake()

  return () => {
    if (frame !== 0) cancelAnimationFrame(frame)
    frame = 0
    observer?.disconnect()
    resized?.disconnect()
    themed.disconnect()
    document.removeEventListener('visibilitychange', wake)
    reduce.removeEventListener('change', relayout)
  }
}
