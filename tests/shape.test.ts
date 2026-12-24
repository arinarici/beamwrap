import { describe, expect, it } from 'vitest'
import type { Pt } from '../src/shared/geometry'
import {
  bendEdge, circle, corner, encloses, fillShapes, flatten, hitTest, insertPoint, moveHandle, pullBox, rectangle, setCurved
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
