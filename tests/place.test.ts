import { describe, expect, it } from 'vitest'
import { cellQuads, rectQuad } from '../src/shared/geometry'
import type { Pt, Quad } from '../src/shared/geometry'
import { boxCorners, inBox, movedPlace, pictureBox, resizedPlace, sideBySide } from '../src/shared/place'
import { flatOffsets, warper } from '../src/shared/surface'

const start = { x: 0, y: 0, zoom: 1 }
const near = (a: Pt, b: Pt): void => {
  expect(a.x).toBeCloseTo(b.x, 5)
  expect(a.y).toBeCloseTo(b.y, 5)
}

describe('pictures in a mask', () => {
  it('shows all of a picture, or fills the mask', () => {
    expect(pictureBox('fit', undefined, 2, 1)).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 1 })
    expect(pictureBox('fill', undefined, 2, 1)).toEqual({ x: 0.5, y: 0.5, w: 1, h: 2 })
    expect(pictureBox('fit', undefined, 1, 2)).toEqual({ x: 0.5, y: 0.5, w: 1, h: 0.5 })
    expect(pictureBox('fill', undefined, 1, 2)).toEqual({ x: 0.5, y: 0.5, w: 2, h: 1 })
  })
  it('moves, and snaps to the edges and the middle', () => {
    const box = pictureBox('fit', undefined, 2, 1)
    expect(movedPlace(start, box, { x: 0.1, y: 0 }).x).toBeCloseTo(0.1)
    expect(movedPlace(start, box, { x: 0.005, y: 0 }).x).toBe(0)
    expect(movedPlace(start, box, { x: 0.255, y: 0 }).x).toBe(0.25)
  })
  it('keeps the opposite corner still while resizing', () => {
    const box = pictureBox('fit', undefined, 2, 1)
    const place = resizedPlace(start, box, 2, { x: 0.5, y: 0.5 })
    expect(place.zoom).toBeCloseTo(0.5)
    near(boxCorners(pictureBox('fit', place, 2, 1))[0], boxCorners(box)[0])
    expect(resizedPlace(start, box, 2, { x: -5, y: -5 }).zoom).toBeGreaterThan(0)
  })
  it('lays pictures out without overlap', () => {
    for (const count of [2, 3, 4, 7]) {
      const boxes = sideBySide(count).map((p) => pictureBox('fit', p, 1.6, 1.6))
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1)) expect(inBox(b, a)).toBe(false)
      for (const b of boxes) for (const c of boxCorners(b)) expect(Math.min(c.x, c.y, 1 - c.x, 1 - c.y)).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('mapping back', () => {
  const src = rectQuad(100, 50, 800, 500)
  const dst: Quad = [{ x: 0.2, y: 0.3 }, { x: 0.8, y: 0.25 }, { x: 0.9, y: 0.9 }, { x: 0.15, y: 0.85 }]
  it('undoes the warp, bent or not', () => {
    const offsets = flatOffsets(4).map((_, i) => ({ x: Math.sin(i) * 0.02, y: Math.cos(i) * 0.02 }))
    for (const s of [
      { src, dst, grid: 0 as const, offsets: [], touched: true },
      { src, dst, grid: 4 as const, offsets, touched: true }
    ]) {
      const w = warper(s)
      for (const p of [{ x: 200, y: 120 }, { x: 640, y: 410 }]) near(w.back(w.point(p)), p)
    }
  })
  it('cuts a quad into cells that meet', () => {
    const cells = cellQuads(dst, 2, 2)
    expect(cells).toHaveLength(4)
    near(cells[0][0], dst[0])
    near(cells[3][2], dst[2])
    near(cells[0][2], cells[3][0])
    near(cells[1][3], cells[0][2])
  })
})
