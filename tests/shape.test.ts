import { describe, expect, it } from 'vitest'
import type { Pt } from '../src/shared/geometry'
import {
  bendEdge, boundsOf, circle, corner, encloses, fillShapes, flatten, frameAround, hitTest, insertPoint, moveHandle, pullBox, rectangle,
  resizeAll, setCurved, stretchAll, turnAll, turnBetween
} from '../src/shared/shape'
import type { PenPoint } from '../src/shared/shape'

const square = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }].map(corner)
const area = (points: PenPoint[]): number => fillShapes([{ id: 'a', points }], 200, 200).reduce((a, b) => a + b, 0)
const gap = (line: Pt[], p: Pt): number => Math.min(...line.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))

describe('shapes', () => {
  it('fills straight and curved outlines', () => {
    expect(area(square)).toBe(6400)
    const round = circle({ x: 60, y: 60, width: 80, height: 80 })
    expect(Math.abs(area(round) / (Math.PI * 1600) - 1)).toBeLessThan(0.01)
    for (const p of flatten(round)) expect(Math.abs(Math.hypot(p.x - 100, p.y - 100) - 40)).toBeLessThan(0.05)
    const oval = circle({ x: 20, y: 60, width: 160, height: 80 })
    expect(Math.abs(area(oval) / (Math.PI * 3200) - 1)).toBeLessThan(0.01)
  })
  it('pulls a box open in any direction, evenly or from its middle, and inside the photo', () => {
    const room = { width: 200, height: 100 }
    const box = { x: 50, y: 20, width: 60, height: 30 }
    expect(pullBox({ x: 50, y: 20 }, { x: 110, y: 50 }, room)).toEqual(box)
    expect(pullBox({ x: 110, y: 50 }, { x: 50, y: 20 }, room)).toEqual(box)
    expect(pullBox({ x: 80, y: 35 }, { x: 50, y: 50 }, room, false, true)).toEqual(box)
    expect(pullBox({ x: 50, y: 20 }, { x: 110, y: 30 }, room, true)).toEqual({ x: 50, y: 20, width: 60, height: 60 })
    expect(pullBox({ x: 50, y: 20 }, { x: 10, y: 30 }, room, true)).toEqual({ x: 10, y: 20, width: 40, height: 40 })
    // At the edge of the photo it stops, and an even one stays even.
    expect(pullBox({ x: 50, y: 20 }, { x: 300, y: 300 }, room)).toEqual({ x: 50, y: 20, width: 150, height: 80 })
    expect(pullBox({ x: 50, y: 20 }, { x: 300, y: 30 }, room, true)).toEqual({ x: 50, y: 20, width: 80, height: 80 })
    expect(pullBox({ x: 50, y: 20 }, { x: 300, y: 30 }, room, true, true)).toEqual({ x: 30, y: 0, width: 40, height: 40 })
    expect(rectangle(box)).toEqual([[50, 20], [110, 20], [110, 50], [50, 50]].map(([x, y]) => corner({ x, y })))
  })
  it('resizes a whole shape from a corner, in proportion', () => {
    const box = { x: 20, y: 40, width: 80, height: 40 }
    for (const shape of [rectangle(box), circle(box)]) {
      const near = (points: PenPoint[], x: number, y: number, width: number): void => {
        const b = boundsOf(points)
        for (const [got, want] of [[b.x, x], [b.y, y], [b.width, width], [b.height, width / 2]]) expect(Math.abs(got - want)).toBeLessThan(0.05)
      }
      // Bottom right, straight along the diagonal; then top left; then from the middle.
      near(resizeAll(shape, 2, { x: 40, y: 20 }, 1), 20, 40, 120)
      near(resizeAll(shape, 0, { x: 40, y: 20 }, 1), 60, 60, 40)
      near(resizeAll(shape, 2, { x: 20, y: 10 }, 1, true), 0, 30, 120)
      // Pulled past the opposite corner it stays small instead of turning inside out.
      near(resizeAll(shape, 2, { x: -500, y: -500 }, 8), 20, 40, 8)
    }
    expect(Math.abs(area(resizeAll(circle({ x: 60, y: 60, width: 40, height: 40 }), 2, { x: 40, y: 40 }, 1)) / (Math.PI * 1600) - 1)).toBeLessThan(0.01)
  })
  it('stretches a whole shape, width and height apart', () => {
    const box = { x: 20, y: 40, width: 80, height: 40 }
    for (const shape of [rectangle(box), circle(box)]) {
      const near = (points: PenPoint[], ...want: number[]): void => {
        const b = boundsOf(points)
        for (const [i, got] of [b.x, b.y, b.width, b.height].entries()) expect(Math.abs(got - want[i])).toBeLessThan(0.05)
      }
      // Bottom right, only sideways, then only down; then top left; then from the middle.
      near(stretchAll(shape, 2, { x: 40, y: 0 }, 1), 20, 40, 120, 40)
      near(stretchAll(shape, 2, { x: 0, y: 30 }, 1), 20, 40, 80, 70)
      near(stretchAll(shape, 0, { x: 10, y: -20 }, 1), 30, 20, 70, 60)
      near(stretchAll(shape, 1, { x: 10, y: -5 }, 1, true), 10, 35, 100, 50)
      // Pulled past the opposite corner it stays small instead of turning inside out.
      near(stretchAll(shape, 2, { x: -500, y: 10 }, 8), 20, 40, 8, 50)
    }
    // A leaning rectangle gets longer along its own side and stays a rectangle.
    const leaning = turnAll(rectangle(box), 30)
    const along = { x: 40 * Math.cos(Math.PI / 6), y: 40 * Math.sin(Math.PI / 6) }
    const [a, b, c, d] = stretchAll(leaning, 2, along, 1)
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(120)
    expect(Math.hypot(d.x - a.x, d.y - a.y)).toBeCloseTo(40)
    expect((b.x - a.x) * (d.x - a.x) + (b.y - a.y) * (d.y - a.y)).toBeCloseTo(0)
    expect([a.x, a.y, c.x - b.x]).toEqual([leaning[0].x, leaning[0].y, d.x - a.x].map((v) => expect.closeTo(v)))
  })
  it('turns a whole shape and settles where it is level', () => {
    const box = rectangle({ x: 20, y: 40, width: 80, height: 40 })
    const upright = boundsOf(turnAll(box, 90))
    for (const [got, want] of [[upright.x, 40], [upright.y, 20], [upright.width, 40], [upright.height, 80]]) expect(got).toBeCloseTo(want)
    const middle = { x: 60, y: 60 }
    const at = (degrees: number): Pt => ({
      x: middle.x + 50 * Math.cos((degrees * Math.PI) / 180), y: middle.y + 50 * Math.sin((degrees * Math.PI) / 180)
    })
    expect(turnBetween(box, at(-90), at(-60))).toBeCloseTo(30)
    expect(turnBetween(box, at(-90), at(-1.5))).toBe(90)
    expect(turnBetween(box, at(-90), at(-88.5))).toBe(0)
    // A tilted one finds its way back to level.
    expect(turnBetween(turnAll(box, 25), at(-65), at(-88.5))).toBeCloseTo(-25)
    expect(turnAll(turnAll(circle({ x: 0, y: 0, width: 9, height: 5 }), 40), -40)[1].out!.y).toBeCloseTo(2.5 * 0.5523)
  })
  it('keeps the frame of a shape on the photo', () => {
    const room = { width: 200, height: 100 }
    expect(frameAround({ x: 50, y: 40, width: 60, height: 20 }, 10, room)).toEqual({ x: 40, y: 30, width: 80, height: 40 })
    // A shape over the whole photo gets it inside.
    expect(frameAround({ x: 0, y: 0, width: 200, height: 100 }, 10, room)).toEqual({ x: 10, y: 10, width: 180, height: 80 })
    // One that was moved off it can still be brought back.
    const lost = frameAround({ x: -90, y: 120, width: 30, height: 30 }, 10, room)
    expect(lost).toEqual({ x: 5, y: 75, width: 20, height: 20 })
  })
  it('joins overlapping shapes and clips at the photo edge', () => {
    const second = square.map((p) => ({ ...p, x: p.x + 40 }))
    const both = fillShapes([{ id: 'a', points: square }, { id: 'b', points: second }], 100, 100)
    expect(both.reduce((a, b) => a + b, 0)).toBe(90 * 80)
  })
  it('needs three corners, or two points and a curve', () => {
    expect(encloses(square.slice(0, 2))).toBe(false)
    expect(encloses(setCurved(square, 0, true).slice(0, 2))).toBe(true)
  })
  it('bends an edge so that it follows the pointer', () => {
    for (const t of [0.2, 0.5, 0.75]) {
      const to = { x: 10 + 80 * t, y: 30 }
      const bent = bendEdge(square, 0, t, to)
      expect(gap(flatten(bent), to)).toBeLessThan(3)
      expect(area(bent)).toBeLessThan(6400)
      expect(bent[2]).toEqual(square[2])
    }
  })
  it('adds a point without changing the outline', () => {
    const curved = bendEdge(square, 1, 0.5, { x: 130, y: 50 })
    const more = insertPoint(curved, 1, 0.3)
    expect(more).toHaveLength(5)
    expect(Math.abs(area(more) - area(curved))).toBeLessThan(20)
    expect(insertPoint(square, 3, 0.5)[4]).toEqual(corner({ x: 10, y: 50 }))
  })
  it('turns the opposite handle on smooth points only', () => {
    const smooth = setCurved(square, 0, true)
    const turned = moveHandle(smooth, 0, 'out', { x: 0, y: 30 })[0]
    expect(turned.in!.x).toBeCloseTo(0)
    expect(turned.in!.y).toBeLessThan(0)
    const broken = moveHandle(smooth, 0, 'out', { x: 0, y: 30 }, true)[0]
    expect(broken.in).toEqual(smooth[0].in)
    expect(broken.smooth).toBe(false)
  })
  it('grabs handles, then points, then lines, then the inside', () => {
    const points = setCurved(square, 0, true)
    const shapes = [{ id: 'a', points }]
    const handle = { x: 10 + points[0].out!.x, y: 10 + points[0].out!.y }
    expect(hitTest(shapes, { shapeId: 'a', index: 0 }, handle, 5)).toMatchObject({ kind: 'handle', side: 'out' })
    expect(hitTest(shapes, null, handle, 5)?.kind).not.toBe('handle')
    expect(hitTest(shapes, null, { x: 88, y: 91 }, 5)).toMatchObject({ kind: 'point', index: 2 })
    const line = hitTest(shapes, null, { x: 70, y: 92 }, 5)
    expect(line).toMatchObject({ kind: 'edge', index: 2 })
    expect(line?.kind === 'edge' && line.t).toBeCloseTo(0.25)
    expect(hitTest(shapes, null, { x: 50, y: 50 }, 5)).toEqual({ kind: 'inside', shapeId: 'a' })
    expect(hitTest(shapes, null, { x: 150, y: 150 }, 5)).toBeNull()
  })
})
