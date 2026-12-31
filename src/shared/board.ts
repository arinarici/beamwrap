import { chance } from './content'
import { adjugate, applyRaw, quadAspect, unitToQuad } from './geometry'
import type { Pt, Quad } from './geometry'
import { distanceAt } from './mask'
import type { DistanceField } from './mask'
import { boxPoint } from './place'
import type { Box } from './place'

/** Which spots of a rectangle a game may use, row by row from the top. */
export interface Area {
  columns: number
  rows: number
  free: Uint8Array
}

/** Where one game is played, in shares of the area. */
export interface Board {
  x: number
  y: number
  w: number
  h: number
  /** Cells across and up, for games with a walk. */
  columns: number
  rows: number
  /** Where its cells begin in `walks`, and how many steps its walk has. */
  start: number
  length: number
}

export interface Boards {
  boards: Board[]
  /**
   * Four numbers for each cell, from the bottom left: at which step the walk comes past it, or -1. Then, for the step
   * with the number of this cell, the column and row where it is.
   */
  walks: Float32Array
}

export const MAX_BOARDS = 32
/** Spots along the longer side of an area. */
const FINE = 320
/** Parts of a mask that are smaller than this share of the largest one get no game. */
const SMALLEST = 0.05

const areaFor = (aspect: number): Area => {
  const columns = Math.max(Math.round(FINE * Math.min(aspect, 1)), 32)
  const rows = Math.max(Math.round(FINE / Math.max(aspect, 1)), 32)
  return { columns, rows, free: new Uint8Array(columns * rows) }
}

export function wholeArea(aspect: number): Area {
  const area = areaFor(aspect)
  area.free.fill(1)
  return area
}

/** The part of a frame that masks cover. The gaps between the cells of a grid count, as together they are one mask. */
export function maskedArea(frame: Quad, masks: { field: DistanceField; grow: number }[]): Area {
  const area = areaFor(quadAspect(frame))
  const { columns, rows, free } = area
  const toPhoto = unitToQuad(frame)
  const toFrame = adjugate(toPhoto)
  for (const { field, grow } of masks) {
    const reach = (masks.length > 1 ? Math.max(grow, 0) + 1 : grow) + 0.75
    const { x, y, width, height } = field
    const corners = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]].map(([px, py]) => applyRaw(toFrame, { x: px, y: py }))
    // Seen at a slant a corner may lie behind the viewer. Then the whole frame is looked at.
    const isSeen = corners.every((c) => c[2] > 0) || corners.every((c) => c[2] < 0)
    const span = (axis: 0 | 1, size: number): [number, number] => {
      if (!isSeen) return [0, size]
      const at = corners.map((c) => (c[axis] / c[2]) * size)
      return [Math.max(Math.floor(Math.min(...at)), 0), Math.min(Math.ceil(Math.max(...at)), size)]
    }
    const [left, right] = span(0, columns)
    const [top, bottom] = span(1, rows)
    for (let j = top; j < bottom; j++)
      for (let i = left; i < right; i++) {
        if (free[j * columns + i]) continue
        const [u, v, w] = applyRaw(toPhoto, { x: (i + 0.5) / columns, y: (j + 0.5) / rows })
        if (distanceAt(field, Math.floor(u / w), Math.floor(v / w)) <= reach) free[j * columns + i] = 1
      }
  }
  return area
}

/** The same area as seen from a box that may be smaller, turned, or stick out of it. */
export function areaInBox(area: Area, box: Box): Area {
  if (!box.turn && box.x === 0.5 && box.y === 0.5 && box.w === 1 && box.h === 1) return area
  const seen = areaFor((box.w * box.aspect) / box.h)
  const from = boxPoint(box, -1, -1)
  const [right, below] = [boxPoint(box, 1, -1), boxPoint(box, -1, 1)]
  const step = (to: Pt, count: number): Pt => ({ x: (to.x - from.x) / count, y: (to.y - from.y) / count })
  const [across, down] = [step(right, seen.columns), step(below, seen.rows)]
  for (let j = 0; j < seen.rows; j++)
    for (let i = 0; i < seen.columns; i++) {
      const x = Math.floor((from.x + across.x * (i + 0.5) + down.x * (j + 0.5)) * area.columns)
      const y = Math.floor((from.y + across.y * (i + 0.5) + down.y * (j + 0.5)) * area.rows)
      if (x >= 0 && y >= 0 && x < area.columns && y < area.rows) seen.free[j * seen.columns + i] = area.free[y * area.columns + x]
    }
  return seen
}

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

interface Region extends Rect {
  count: number
  has: (i: number) => boolean
}

/** The parts of an area that hang together, the largest first. */
function regionsOf({ columns, rows, free }: Area): Region[] {
  const label = new Int32Array(free.length)
  const regions: Region[] = []
  const stack: number[] = []
  for (let first = 0; first < free.length; first++) {
    if (!free[first] || label[first]) continue
    const id = regions.length + 1
    const r: Region = { left: columns, top: rows, right: 0, bottom: 0, count: 0, has: (i) => label[i] === id }
    const visit = (i: number): void => {
      if (!free[i] || label[i]) return
      label[i] = id
      stack.push(i)
    }
    visit(first)
    while (stack.length) {
      const i = stack.pop()!
      const x = i % columns
      const y = (i - x) / columns
      r.count++
      r.left = Math.min(r.left, x)
      r.right = Math.max(r.right, x + 1)
      r.top = Math.min(r.top, y)
      r.bottom = Math.max(r.bottom, y + 1)
      if (x > 0) visit(i - 1)
      if (x < columns - 1) visit(i + 1)
      if (y > 0) visit(i - columns)
      if (y < rows - 1) visit(i + columns)
    }
    regions.push(r)
  }
  regions.sort((a, b) => b.count - a.count)
  return regions.filter((r) => r.count >= regions[0].count * SMALLEST).slice(0, MAX_BOARDS)
}

/** The largest rectangle that lies wholly inside a region. */
function rectangleIn(region: Region, columns: number): Rect {
  const width = region.right - region.left
  const heights = new Int32Array(width + 1)
  let best: Rect = { left: region.left, top: region.top, right: region.left + 1, bottom: region.top + 1 }
  let most = 0
  for (let y = region.top; y < region.bottom; y++) {
    const open: number[] = []
    for (let x = 0; x <= width; x++) {
      heights[x] = x < width && region.has(y * columns + region.left + x) ? heights[x] + 1 : 0
      while (open.length && heights[open.at(-1)!] >= heights[x]) {
        const height = heights[open.pop()!]
        const left = open.length ? open.at(-1)! + 1 : 0
        if (height * (x - left) <= most) continue
        most = height * (x - left)
        best = { left: region.left + left, right: region.left + x, top: y + 1 - height, bottom: y + 1 }
      }
      open.push(x)
    }
  }
  return best
}

/** Adds up spots, so that any rectangle is counted at once. */
function counter(region: Region, columns: number): (r: Rect) => number {
  const { left, top } = region
  const width = region.right - left + 1
  const sums = new Int32Array(width * (region.bottom - top + 1))
  for (let y = 1; y <= region.bottom - top; y++)
    for (let x = 1; x < width; x++)
      sums[y * width + x] =
        sums[y * width + x - 1] + sums[(y - 1) * width + x] - sums[(y - 1) * width + x - 1] +
        (region.has((top + y - 1) * columns + left + x - 1) ? 1 : 0)
  const at = (x: number, y: number): number => sums[(y - top) * width + x - left]
  return (r) => at(r.right, r.bottom) - at(r.left, r.bottom) - at(r.right, r.top) + at(r.left, r.top)
}

/** Blocks of two by two cells, laid over a rectangle. */
interface Blocks {
  rect: Rect
  across: number
  down: number
  isFree: Uint8Array
  covered: number
}

/** How much of a block has to lie in the mask. */
const INSIDE = 0.95

function blocksIn(rect: Rect, across: number, down: number, count: (r: Rect) => number): Blocks {
  const isFree = new Uint8Array(across * down)
  const xs = Array.from({ length: across + 1 }, (_, i) => Math.round(rect.left + ((rect.right - rect.left) * i) / across))
  const ys = Array.from({ length: down + 1 }, (_, i) => Math.round(rect.top + ((rect.bottom - rect.top) * i) / down))
  let covered = 0
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const size = (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j])
      if (!size || count({ left: xs[i], right: xs[i + 1], top: ys[j], bottom: ys[j + 1] }) < size * INSIDE) continue
      isFree[j * across + i] = 1
      covered += size
    }
  return { rect, across, down, isFree, covered }
}

/** An empty rectangle of this share of a region is seen as a part that was forgotten. */
const FORGOTTEN = 0.02
/** How much of an empty piece is a rectangle at least. Along a round or slanted edge it is less: there blocks never fit. */
const SQUARE = 0.67

/** Whether blocks leave out a part of their region that finer ones could go into: `least` is how small those can get. */
function leavesOut(region: Region, columns: number, { rect, across, down, isFree }: Blocks, least: number): boolean {
  const [w, h] = [(rect.right - rect.left) / across, (rect.bottom - rect.top) / down]
  const isEmpty = (n: number): boolean => {
    if (!region.has(n)) return false
    const x = n % columns
    const [i, j] = [Math.floor((x + 0.5 - rect.left) / w), Math.floor(((n - x) / columns + 0.5 - rect.top) / h)]
    return i < 0 || j < 0 || i >= across || j >= down || !isFree[j * across + i]
  }
  const { left, right, top, bottom } = rectangleIn({ ...region, has: isEmpty }, columns)
  const size = (right - left) * (bottom - top)
  if (size < region.count * FORGOTTEN || Math.min(right - left, bottom - top) < least) return false
  // The whole empty piece that the rectangle is in.
  const piece = [top * columns + left]
  const seen = new Set(piece)
  for (const n of piece) {
    const x = n % columns
    for (const m of [x > 0 ? n - 1 : -1, x < columns - 1 ? n + 1 : -1, n - columns, n + columns]) if (!seen.has(m) && isEmpty(m)) seen.add(m), piece.push(m)
  }
  return size >= piece.length * SQUARE
}

const INSETS = [0, 0.02, 0.04, 0.07, 0.1]
/** Blocks along one side. More of them would be smaller than what an area can tell apart. */
const MOST_BLOCKS = 100

/** Lays blocks over a region, a little inside its outermost points where more of them fit that way. */
function fitted(region: Region, count: (r: Rect) => number, blocksFor: (r: Rect) => [number, number], isMovable: boolean): Blocks {
  const lay = (r: Rect): Blocks => blocksIn(r, ...blocksFor(r), count)
  let best = lay(region)
  if (!isMovable) return best
  const [width, height] = [region.right - region.left, region.bottom - region.top]
  for (let round = 0; round < 2 && best.covered < region.count * 0.97; round++)
    for (const side of ['left', 'right', 'top', 'bottom'] as const)
      for (const inset of INSETS) {
        const by = inset * (side === 'left' || side === 'right' ? width : height)
        const tried = lay({ ...best.rect, [side]: region[side] + (side === 'left' || side === 'top' ? by : -by) })
        if (tried.covered > best.covered) best = tried
      }
  return best
}

const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]]

/** The groups of blocks that hang together. */
function islandsOf({ across, down, isFree }: Blocks): number[][] {
  const seen = new Uint8Array(isFree.length)
  const islands: number[][] = []
  for (let first = 0; first < isFree.length; first++) {
    if (!isFree[first] || seen[first]) continue
    const island = [first]
    seen[first] = 1
    for (const b of island)
      for (const [x, y] of WAYS) {
        const [i, j] = [(b % across) + x, Math.floor(b / across) + y]
        const next = j * across + i
        if (i < 0 || j < 0 || i >= across || j >= down || !isFree[next] || seen[next]) continue
        seen[next] = 1
        island.push(next)
      }
    islands.push(island)
  }
  const most = Math.max(...islands.map((i) => i.length))
  return islands.filter((i) => i.length > 1 || most === 1)
}

/**
 * A closed walk that comes past every cell once. A tree is grown over the blocks at random, and the walk goes all the
 * way around it. That works for any shape.
 */
function walkOver(island: number[], across: number, random: () => number): Pt[] {
  const inside = new Set(island)
  const joins = new Map<number, number>([[island[0], 0]])
  const path: { block: number; way: number }[] = [{ block: island[0], way: -1 }]
  const beside = (block: number, way: number): number | null => {
    const i = (block % across) + WAYS[way][0]
    const next = block + WAYS[way][0] + WAYS[way][1] * across
    return i >= 0 && i < across && inside.has(next) ? next : null
  }
  while (path.length) {
    const { block, way } = path.at(-1)!
    const open = [0, 1, 2, 3].filter((w) => {
      const next = beside(block, w)
      return next !== null && !joins.has(next)
    })
    if (!open.length) {
      path.pop()
      continue
    }
    const to = open.includes(way) && random() < 0.4 ? way : open[Math.floor(random() * open.length)]
    const next = beside(block, to)!
    joins.set(block, joins.get(block)! | (1 << to))
    joins.set(next, 1 << (to + 2) % 4)
    path.push({ block: next, way: to })
  }
  // Clockwise inside a block, from the top left. Where the tree goes on, the walk changes over to the next block.
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]]
  const walk: Pt[] = []
  let [block, corner] = [island[0], 0]
  while (walk.length < island.length * 4) {
    walk.push({ x: (block % across) * 2 + corners[corner][0], y: Math.floor(block / across) * 2 + corners[corner][1] })
    if (joins.get(block)! & (1 << corner)) {
      block = beside(block, corner)!
      corner = (corner + 3) % 4
    } else corner = (corner + 1) % 4
  }
  return walk
}

/** How much finer the cells may get to cover more of the mask, and how much more that has to be each time they are halved. */
const FINER = [1, 1.2, 1.4, 1.6, 1.8, 2, 2.4, 2.8, 3.2, 4]
const GAIN = 0.08
/** What it costs to leave out a whole part of a mask. That is worth cells of a third of the size. */
const LOSS = 0.15

/**
 * Lays out a game in the free part of an area that is `aspect` as wide as high. `cells` says how many go from side to
 * side at the narrowest, for games that need a walk; the others get a rectangle. Every part of a mask gets a game of
 * its own, unless someone `placed` the area by hand: then it is used as it is.
 */
export function boardsIn(area: Area, aspect: number, cells: number | null, placed: boolean): Boards {
  const { columns, rows } = area
  const share = (r: Rect): Pick<Board, 'x' | 'y' | 'w' | 'h'> => ({
    x: r.left / columns, y: r.top / rows, w: (r.right - r.left) / columns, h: (r.bottom - r.top) / rows
  })
  const all: Region = { left: 0, top: 0, right: columns, bottom: rows, count: area.free.reduce((a, b) => a + b, 0), has: (i) => !!area.free[i] }
  if (cells === null) {
    const plain = { columns: 0, rows: 0, start: 0, length: 0 }
    const rects = placed || !all.count ? [all] : regionsOf(area).map((r) => rectangleIn(r, columns))
    return { boards: rects.map((r) => ({ ...share(r), ...plain })), walks: new Float32Array(4) }
  }
  if (!all.count) return boardsIn(wholeArea(aspect), aspect, cells, true)

  const regions = placed ? [all] : regionsOf(area)
  const counters = regions.map((r) => counter(r, columns))
  const size = (r: Rect): [number, number] => [((r.right - r.left) / columns) * aspect, (r.bottom - r.top) / rows]
  const total = regions.reduce((sum, r) => sum + r.count, 0)
  const enough = placed ? 0.6 : 0.88
  // The smallest block, in spots of the area.
  const least = ((2 * Math.min(...size(regions[0]))) / (cells * FINER.at(-1)!)) * rows
  let best: Blocks[] = []
  let most = 0
  for (const finer of FINER) {
    const block = (2 * Math.min(...size(regions[0]))) / (cells * finer)
    const blocksFor = (r: Rect): [number, number] => size(r).map((v) => Math.min(Math.max(Math.round(v / block), 1), MOST_BLOCKS)) as [number, number]
    const laid = regions.map((r, k) => fitted(r, counters[k], blocksFor, !placed))
    const covered = laid.reduce((sum, b) => sum + b.covered, 0) / total
    // A place chosen by hand may well stick out of the mask.
    const forgets = !placed && laid.some((b, k) => b.covered > 0 && leavesOut(regions[k], columns, b, least))
    const worth = covered - GAIN * Math.log2(finer) - (forgets ? LOSS : 0)
    if (covered && (!best.length || worth > most)) [best, most] = [laid, worth]
    if (covered >= enough && !forgets) break
  }
  // A mask that is thinner than any cell.
  if (!best.length) return boardsIn(wholeArea(aspect), aspect, cells, true)

  const boards: Board[] = []
  const walks: number[] = []
  const islands = best.flatMap((b) => (b.covered ? islandsOf(b).map((island) => ({ b, island })) : []))
  islands.sort((p, q) => q.island.length - p.island.length)
  for (const { b, island } of islands.slice(0, MAX_BOARDS)) {
    const [xs, ys] = [island.map((n) => n % b.across), island.map((n) => Math.floor(n / b.across))]
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...ys), Math.max(...ys) + 1]
    const [w, h] = [(b.rect.right - b.rect.left) / b.across, (b.rect.bottom - b.rect.top) / b.down]
    const board: Board = {
      ...share({ left: b.rect.left + left * w, right: b.rect.left + right * w, top: b.rect.top + top * h, bottom: b.rect.top + bottom * h }),
      columns: (right - left) * 2, rows: (bottom - top) * 2, start: walks.length / 4, length: island.length * 4
    }
    const own = Array.from({ length: board.columns * board.rows * 4 }, (_, i): number => (i % 4 ? 0 : -1))
    const walk = walkOver(island, b.across, chance(boards.length * 101 + island.length * 7 + b.across))
    for (const [step, p] of walk.entries()) {
      const [x, y] = [p.x - left * 2, board.rows - 1 - (p.y - top * 2)]
      own[(y * board.columns + x) * 4] = step
      own[step * 4 + 1] = x
      own[step * 4 + 2] = y
    }
    for (const v of own) walks.push(v)
    boards.push(board)
  }
  return { boards, walks: new Float32Array(walks) }
}
