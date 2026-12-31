import { describe, expect, it } from 'vitest'
import { circle, corner, fillShapes, flatten, moveAll, rectangle, turnAll } from '../src/shared/shape'
import type { PenPoint } from '../src/shared/shape'
import { signedArea } from '../src/shared/trace'
import { unite } from '../src/shared/unite'

const W = 700
const H = 900
const fill = (outlines: PenPoint[][]): Uint8Array => fillShapes(outlines.map((points, i) => ({ id: String(i), points })), W, H)
const box = (x: number, y: number, width: number, height: number): PenPoint[] => rectangle({ x, y, width, height })
const at = (points: PenPoint[]): string[] => points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).sort()
/** How many pixels differ from the shapes as they lie over each other. */
function wrong(before: PenPoint[][], after: PenPoint[][]): number {
  const [a, b] = [fill(before), fill(after)]
  return a.reduce((sum, v, i) => sum + (v === b[i] ? 0 : 1), 0)
}
/** Parts that hang together, without the few pixels that come loose at the end of a thin tip. */
function pieces(data: Uint8Array): number {
  const seen = new Uint8Array(data.length)
  let count = 0
  for (let first = 0; first < data.length; first++) {
    if (!data[first] || seen[first]) continue
    let size = 0
    const stack = [first]
    seen[first] = 1
    while (stack.length) {
      const i = stack.pop()!
      const x = i % W
      size++
      for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < data.length && data[j] && !seen[j]) (seen[j] = 1), stack.push(j)
    }
    if (size > 40) count++
  }
  return count
}

describe('making one outline of several', () => {
  it('turns two overlapping rectangles into one shape with the corners of both', () => {
    // The user's bookshelf: a wide rectangle, and a smaller one that sticks out at the top.
    const wide = [[6, 77], [565, 80], [565, 833], [2, 824]].map(([x, y]) => corner({ x, y }))
    const small = box(138, 27, 325, 269)
    const all = unite([wide, small], W, H)
    expect(all).toHaveLength(1)
    expect(at(all[0])).toEqual(['138,27', '463,27', '463,79', '565,80', '565,833', '2,824', '6,77', '138,78'].sort())
    expect(wrong([wide, small], all)).toBeLessThan(4)
  })
  it('keeps curves as curves', () => {
    const both = [circle({ x: 100, y: 100, width: 300, height: 300 }), box(250, 200, 300, 100)]
    const [one, ...rest] = unite(both, W, H)
    expect(rest).toEqual([])
    // Three of the circle's points, two where the rectangle leaves it, and two of the rectangle's corners.
    expect(one).toHaveLength(7)
    expect(one.filter((p) => p.smooth)).toHaveLength(3)
    expect(wrong(both, [one])).toBeLessThan(4)
  })
  it('leaves out what lies inside, and keeps apart what does not touch', () => {
    expect(unite([box(100, 100, 300, 300), box(150, 150, 50, 50)], W, H)).toEqual([box(100, 100, 300, 300)])
    expect(unite([box(100, 100, 100, 100), box(300, 100, 100, 100)], W, H)).toHaveLength(2)
  })
  it('joins shapes that share an edge or a part of one', () => {
    expect(unite([box(100, 100, 100, 100), box(200, 100, 100, 100)], W, H).map(at)).toEqual([at(box(100, 100, 200, 100))])
    expect(unite([box(100, 100, 100, 100), box(200, 130, 100, 40)], W, H).map((p) => p.length)).toEqual([8])
    // A copy that lies exactly on the original.
    expect(unite([box(100, 100, 100, 100), box(100, 100, 100, 100)], W, H).map(at)).toEqual([at(box(100, 100, 100, 100))])
    const cells = Array.from({ length: 30 }, (_, i) => box(100 + (i % 5) * 60, 100 + Math.floor(i / 5) * 50, 60, 50))
    expect(unite(cells, W, H).map(at)).toEqual([at(box(100, 100, 300, 300))])
  })
  it('works whichever way the shapes were drawn', () => {
    const back = box(150, 150, 200, 200).reverse()
    const [one, ...rest] = unite([box(100, 100, 150, 150), back], W, H)
    expect([one.length, rest.length]).toEqual([8, 0])
  })
  it('keeps the hole of a frame, also when something is added later', () => {
    const bars = [box(100, 100, 400, 60), box(100, 440, 400, 60), box(100, 100, 60, 400), box(440, 100, 60, 400)]
    const frame = unite(bars, W, H)
    expect(frame).toHaveLength(1)
    expect(wrong(bars, frame)).toBe(0)
    expect(fill(frame)[300 * W + 300]).toBe(0)
    const more = [...frame, box(300, 50, 40, 100)]
    expect(unite(more, W, H)).toHaveLength(1)
    expect(wrong(more, unite(more, W, H))).toBeLessThan(4)
    // What fills the hole takes it away.
    expect(unite([...frame, box(150, 150, 300, 300)], W, H).map(at)).toEqual([at(box(100, 100, 400, 400))])
  })
  it('gets past places where several lines cross almost in one point', () => {
    const rings = Array.from({ length: 60 }, (_, i) => circle({ x: 20 + (i % 10) * 55, y: 20 + Math.floor(i / 10) * 60, width: 80, height: 80 }))
    const all = unite(rings, W, H)
    expect(all).toHaveLength(1)
    // Traced along the pixels it would have no curves left.
    expect(all[0].filter((p) => p.in || p.out).length).toBeGreaterThan(20)
    // Between every four circles, a gap of two pixels is filled on purpose.
    expect(wrong(rings, all)).toBeLessThan(45 * 2 + 12)
  })
  it('covers what the shapes covered, with one outline for every piece', () => {
    let seed = 7
    let apart = 0
    const random = (from: number, to: number): number => from + (to - from) * ((seed = (seed * 48271) % 2147483647) / 2147483647)
    for (let round = 0; round < 150; round++) {
      const shapes = Array.from({ length: 2 + (round % 5) }, (_, i) => {
        const b = { x: random(20, 400), y: random(20, 600), width: random(60, 280), height: random(60, 280) }
        const kind = (round + i) % 3
        if (kind === 0) return turnAll(rectangle(b), random(0, 90))
        if (kind === 1) return circle(b)
        return moveAll([corner({ x: 0, y: 0 }), corner({ x: b.width, y: 20 }), corner({ x: b.width / 2, y: b.height / 3 }), corner({ x: b.width * 0.8, y: b.height })], b)
      })
      const all = unite(shapes, W, H)
      const filled = fill(shapes)
      const off = wrong(shapes, all)
      expect(off, `round ${round}`).toBeLessThan(12)
      // Pixels can touch where two shapes still have a hair's breadth between them.
      const more = all.filter((points) => signedArea(flatten(points)) > 60).length - pieces(filled)
      expect(more, `round ${round}: outlines`).toBeGreaterThanOrEqual(0)
      apart += more
      expect(all.every((points) => flatten(points).every((p) => Number.isFinite(p.x + p.y)))).toBe(true)
      expect(all.flat().length, `round ${round}: points`).toBeLessThan(shapes.flat().length * 3 + 12)
    }
    expect(apart).toBeLessThan(4)
  })
})
