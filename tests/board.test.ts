import { describe, expect, it } from 'vitest'
import { areaInBox, boardsIn, maskedArea, wholeArea } from '../src/shared/board'
import type { Area, Boards } from '../src/shared/board'
import { rectQuad } from '../src/shared/geometry'

const inside = (aspect: number, has: (x: number, y: number) => boolean): Area => {
  const area = wholeArea(aspect)
  for (let i = 0; i < area.free.length; i++)
    area.free[i] = has(((i % area.columns) + 0.5) / area.columns, (Math.floor(i / area.columns) + 0.5) / area.rows) ? 1 : 0
  return area
}
/** The cells of each board in the order of its walk, as spots of the area. Checks that the walk is one closed line. */
const walked = ({ boards, walks }: Boards): { x: number; y: number }[][] =>
  boards.map((b) => {
    const cells = Array.from({ length: b.length }, (_, i) => [...walks.subarray((b.start + i) * 4 + 1, (b.start + i) * 4 + 3)])
    for (const [i, [x, y]] of cells.entries()) {
      const [nx, ny] = cells[(i + 1) % cells.length]
      expect(Math.abs(nx - x) + Math.abs(ny - y)).toBe(1)
      expect(walks[(b.start + y * b.columns + x) * 4]).toBe(i)
    }
    expect(new Set(cells.map(String)).size).toBe(b.length)
    const used = Array.from({ length: b.columns * b.rows }, (_, i) => walks[(b.start + i) * 4]).filter((v) => v >= 0)
    expect(used).toHaveLength(b.length)
    return cells.map(([x, y]) => ({ x: b.x + ((x + 0.5) / b.columns) * b.w, y: b.y + (1 - (y + 0.5) / b.rows) * b.h }))
  })

describe('boards for games', () => {
  it('a narrow mask gets one long board, not several', () => {
    const laid = boardsIn(wholeArea(1 / 3), 1 / 3, 10, false)
    expect(laid.boards).toMatchObject([{ x: 0, y: 0, w: 1, h: 1, columns: 10, rows: 30, length: 300 }])
    walked(laid)
    expect(boardsIn(wholeArea(3), 3, 8, false).boards).toMatchObject([{ columns: 24, rows: 8 }])
    expect(boardsIn(wholeArea(1 / 3), 1 / 3, null, false).boards).toMatchObject([{ x: 0, y: 0, w: 1, h: 1 }])
  })
  it('every part of a mask gets a board of its own, right up to its edges', () => {
    const area = inside(1.6, (x) => x < 0.4 || x > 0.7)
    for (const cells of [10, null]) {
      const { boards } = boardsIn(area, 1.6, cells, false)
      expect(boards).toHaveLength(2)
      expect(boards[0].w).toBeCloseTo(0.4, 1)
      expect(boards[1].x).toBeCloseTo(0.7, 1)
    }
    expect(boardsIn(area, 1.6, null, true).boards).toMatchObject([{ x: 0, y: 0, w: 1, h: 1 }])
  })
  it('the walk stays inside any outline and covers most of it', () => {
    const shapes: [string, number, (x: number, y: number) => boolean][] = [
      ['circle', 1, (x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.5],
      ['triangle', 1.2, (x, y) => Math.abs(x - 0.5) < y / 2],
      ['slanted', 0.4, (x, y) => x > 0.08 * y && x < 0.92 + 0.08 * y],
      ['corner', 1, (x, y) => x < 0.35 || y > 0.7],
      ['guitar', 0.45, (x, y) => (Math.abs(x - 0.5) < 0.1 && y < 0.6) || Math.hypot((x - 0.5) * 0.45, y - 0.78) < 0.21]
    ]
    for (const [name, aspect, has] of shapes) {
      const area = inside(aspect, has)
      const laid = boardsIn(area, aspect, 10, false)
      const cells = walked(laid).flat()
      const away = cells.filter((c) => !has(c.x, c.y))
      expect(away, name).toHaveLength(0)
      const share = laid.boards.reduce((sum, b) => sum + (b.w * b.h * b.length) / (b.columns * b.rows), 0) / (area.free.reduce((a, b) => a + b) / area.free.length)
      expect(share, name).toBeGreaterThan(0.72)
      const [rect] = boardsIn(area, aspect, null, false).boards
      for (const x of [0.01, 0.99]) for (const y of [0.01, 0.99]) expect(has(rect.x + rect.w * x, rect.y + rect.h * y), name).toBe(true)
    }
  })
  it('goes into a part that sticks out, with cells that are just small enough', () => {
    // A shelf with something on top of it, as the user merged them.
    const has = (x: number, y: number): boolean => y > 0.062 || (x > 0.24 && x < 0.82)
    const laid = boardsIn(inside(0.7, has), 0.7, 8, false)
    const [cells, ...more] = walked(laid)
    expect(more).toHaveLength(0)
    expect(cells.filter((c) => c.y < 0.062).length).toBeGreaterThan(5)
    expect(cells.every((c) => has(c.x, c.y))).toBe(true)
    expect(laid.boards[0].columns).toBeLessThan(16)
    // Nothing gets smaller for an edge that is only ragged.
    expect(boardsIn(inside(0.7, (x, y) => y > 0.02 + 0.015 * Math.sin(x * 60)), 0.7, 8, false).boards[0].columns).toBe(8)
  })
  it('keeps large cells in a round mask, where blocks never fill the edge', () => {
    const round = (aspect: number): number => boardsIn(inside(aspect, (x, y) => (x - 0.5) ** 2 + (y - 0.5) ** 2 < 0.25), aspect, 8, false).boards[0].columns
    expect(round(1)).toBe(10)
    expect(round(1.7)).toBe(12)
  })
  it('a game placed by hand keeps its size, and what is outside the mask is left out', () => {
    const area = inside(1, (x) => x < 0.5)
    const box = { x: 0.5, y: 0.5, w: 0.8, h: 0.8, turn: 0, aspect: 1 }
    const laid = boardsIn(areaInBox(area, box), 1, 10, true)
    expect(laid.boards).toHaveLength(1)
    for (const c of walked(laid)[0]) expect(c.x).toBeLessThan(0.5)
    expect(laid.boards[0].w / laid.boards[0].columns).toBeCloseTo(0.1)
    const turned = areaInBox(wholeArea(2), { ...box, w: 0.5, h: 1, turn: 90, aspect: 2 })
    expect(turned.columns).toBe(turned.rows)
    expect(turned.free.every(Boolean)).toBe(true)
  })
  it('reads masks in the photo, together and without the gaps between them', () => {
    const field = (left: number, right: number): { x: number; y: number; width: number; height: number; data: Float32Array } => ({
      x: 0, y: 0, width: 200, height: 100, data: Float32Array.from({ length: 20000 }, (_, i) => Math.max(left - (i % 200), (i % 200) - right + 1))
    })
    const frame = rectQuad(0, 0, 200, 100)
    const one = maskedArea(frame, [{ field: field(0, 100), grow: 0 }])
    expect(one.free.reduce((a, b) => a + b, 0) / one.free.length).toBeCloseTo(0.5, 1)
    const both = [{ field: field(0, 100), grow: -5 }, { field: field(100, 200), grow: -5 }]
    expect(boardsIn(maskedArea(frame, both), 2, 10, false).boards).toHaveLength(1)
    expect(maskedArea(frame, [{ field: field(300, 300), grow: 0 }]).free.some(Boolean)).toBe(false)
  })
  it('is quick, and always lays the same boards', () => {
    const area = inside(1, (x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.5)
    const first = boardsIn(area, 1, 10, false)
    const before = performance.now()
    for (let i = 0; i < 5; i++) expect(boardsIn(area, 1, 10, false).walks).toEqual(first.walks)
    expect((performance.now() - before) / 5).toBeLessThan(60)
    expect(boardsIn(inside(1, () => false), 1, 10, false).boards).toHaveLength(1)
    expect(boardsIn(inside(1, (x) => x < 0.006), 1, 10, false).boards.length).toBeGreaterThan(0)
  })
})
