import { describe, expect, it } from 'vitest'
import { emptyHistory, record, redo, undo } from '../src/shared/history'
import {
  ADD, ERASE, MAX_FEATHER, MAX_GROW, distanceAt, emptyLayers, isFilled, maskCorners, maskFrame, outline, paintStroke, removeSpecks,
  shownBox,
  signedDistance
} from '../src/shared/mask'
import { rectQuad } from '../src/shared/geometry'
import type { Pt } from '../src/shared/geometry'
import { corner, fillShapes } from '../src/shared/shape'

const polygon = (width: number, height: number, points: Pt[]) => ({
  ...emptyLayers(width, height),
  shapes: fillShapes([{ id: 'a', points: points.map(corner) }], width, height)
})
const at = (x: number, y: number, w: number): number => y * w + x

describe('mask layers', () => {
  it('fills a polygon exactly', () => {
    const square = [{ x: 10, y: 5 }, { x: 30, y: 5 }, { x: 30, y: 25 }, { x: 10, y: 25 }]
    expect(maskCorners([outline(polygon(50, 40, square))])).toEqual(square)
  })
  it('paints and erases without touching the input', () => {
    const empty = emptyLayers(60, 60)
    const drawn = paintStroke(empty, [{ x: 10, y: 30 }, { x: 50, y: 30 }], 5, ADD)
    const cut = paintStroke(drawn, [{ x: 30, y: 30 }], 4, ERASE)
    expect(maskCorners([outline(empty)])).toBeNull()
    expect(isFilled(drawn, at(30, 30, 60))).toBe(true)
    expect(isFilled(cut, at(30, 30, 60))).toBe(false)
    expect(isFilled(cut, at(15, 30, 60))).toBe(true)
  })
  it('shares one blank layer between masks of the same photo', () => {
    expect(emptyLayers(60, 60).auto).toBe(emptyLayers(60, 60).edits)
    expect(emptyLayers(60, 50).auto.length).toBe(3000)
  })
  it('keeps brush work when the automatic layer changes', () => {
    const drawn = paintStroke(emptyLayers(20, 20), [{ x: 10, y: 10 }], 3, ERASE)
    const redone = { ...drawn, auto: new Uint8Array(400).fill(1) }
    expect(isFilled(redone, at(10, 10, 20))).toBe(false)
    expect(isFilled(redone, at(1, 1, 20))).toBe(true)
  })
})

describe('mask corners', () => {
  const drawn = (points: Pt[]) => outline(polygon(1440, 1920, points))
  it('finds the corners of a wall photographed at an angle', () => {
    // The patch above a TV from the first test on a real wall.
    const wall = [{ x: 250, y: 560 }, { x: 1040, y: 555 }, { x: 1100, y: 975 }, { x: 255, y: 1005 }]
    maskCorners([drawn(wall)])!.forEach((p, i) => {
      expect(Math.hypot(p.x - wall[i].x, p.y - wall[i].y)).toBeLessThan(4)
    })
  })
  it('puts a rectangle around anything that is not four-cornered', () => {
    const round = Array.from({ length: 60 }, (_, i) => ({
      x: 700 + 300 * Math.cos((i / 60) * 2 * Math.PI),
      y: 900 + 400 * Math.sin((i / 60) * 2 * Math.PI)
    }))
    const [a, , c] = maskCorners([drawn(round)])!
    for (const [got, want] of [[a.x, 400], [a.y, 500], [c.x, 1000], [c.y, 1300]]) expect(Math.abs(got - want)).toBeLessThan(3)
  })
  it('covers several masks together', () => {
    const left = drawn(rectQuad(100, 100, 200, 300))
    const right = drawn(rectQuad(900, 100, 200, 300))
    expect(maskCorners([left, right])).toEqual(rectQuad(100, 100, 1000, 300))
  })
})

describe('where content goes', () => {
  const [W, H] = [1342, 1786]
  const drawn = (...shapes: Pt[][]) => outline({ ...emptyLayers(W, H), shapes: fillShapes(shapes.map((points, i) => ({ id: String(i), points: points.map(corner) })), W, H) })
  const wide = [{ x: 12, y: 154 }, { x: 1130, y: 160 }, { x: 1130, y: 1666 }, { x: 4, y: 1648 }]
  const inside = (q: Pt[], p: Pt) => q.every((a, i) => (q[(i + 1) % 4].x - a.x) * (p.y - a.y) - (q[(i + 1) % 4].y - a.y) * (p.x - a.x) > -3)
  it('is the corners of a mask that has four', () => {
    expect(maskFrame([drawn(wide)])).toEqual(maskCorners([drawn(wide)]))
  })
  it('makes room for a part that sticks out, and keeps the perspective', () => {
    const top = rectQuad(276, 54, 650, 538)
    const both = drawn(wide, top)
    // For the points on the wall, the corners of the shelf are what one looks for.
    expect(maskCorners([both])!.some((p) => p.y < 100)).toBe(false)
    const frame = maskFrame([both])!
    for (const p of [...wide, ...top]) expect(inside(frame, p), JSON.stringify(p)).toBe(true)
    // Only the top edge moved, along the sides.
    expect(frame.slice(2)).toEqual(maskCorners([both])!.slice(2))
    expect(frame[0].x).toBeGreaterThan(8)
  })
  it('does not move for a ragged edge', () => {
    const ragged = [...wide.slice(0, 1), { x: 500, y: 140 }, { x: 520, y: 158 }, ...wide.slice(1)]
    expect(maskFrame([drawn(ragged)])).toEqual(maskCorners([drawn(ragged)]))
  })
  it('is empty for an empty mask', () => {
    expect(maskFrame([outline(emptyLayers(W, H))])).toBeNull()
  })
})

describe('removing specks', () => {
  it('fills pinholes and drops stray dots but keeps real holes', () => {
    const w = 100
    const mask = new Uint8Array(w * w)
    for (let y = 10; y < 80; y++) mask.fill(1, at(10, y, w), at(80, y, w))
    const clean = mask.slice()
    for (let y = 40; y < 50; y++) clean.fill(0, at(40, y, w), at(50, y, w))
    const dirty = clean.slice()
    dirty[at(20, 20, w)] = 0
    dirty[at(95, 95, w)] = 1
    expect(removeSpecks(dirty, w, w)).toEqual(clean)
  })
  it('fills a pinhole that has a dot inside it', () => {
    const w = 100
    const clean = new Uint8Array(w * w).fill(1)
    const dirty = clean.slice()
    for (let y = 40; y < 43; y++) dirty.fill(0, at(40, y, w), at(43, y, w))
    dirty[at(41, 41, w)] = 1
    expect(removeSpecks(dirty, w, w)).toEqual(clean)
  })
})

/** The slow way: the nearest pixel on the other side of the edge. Everything beyond the photo is outside. */
function bruteDistance(m: ReturnType<typeof emptyLayers>, x: number, y: number): number {
  const filled = isFilled(m, at(x, y, m.width))
  let best = Infinity
  for (let v = -1; v <= m.height; v++)
    for (let u = -1; u <= m.width; u++) {
      const other = u >= 0 && v >= 0 && u < m.width && v < m.height && isFilled(m, at(u, v, m.width))
      if (other !== filled) best = Math.min(best, Math.hypot(u - x, v - y))
    }
  return filled ? 0.5 - best : best - 0.5
}

describe('signed distance', () => {
  it('leaves nothing out of the box a mask can show in', () => {
    for (const [x0, y0] of [[150, 160], [0, 160], [260, 0]]) {
      const m = emptyLayers(300, 320)
      for (let y = y0; y < y0 + 30; y++) for (let x = x0; x < x0 + 40; x++) m.shapes[y * 300 + x] = 1
      const field = signedDistance(m)
      for (const [grow, feather] of [[0, 0], [40, 80], [-40, 10], [12, 30]]) {
        const box = shownBox(field, grow, feather, m)
        for (let y = 0; y < 320; y++)
          for (let x = 0; x < 300; x++)
            if (distanceAt(field, x, y) - grow < feather / 2 + 14)
              expect(x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height, `${x},${y} with ${grow} and ${feather}`).toBe(true)
        if (x0 && y0 && !feather) expect(box.width).toBeLessThan(80)
      }
    }
  })
  it('matches a brute-force search', () => {
    const w = 24
    const m = paintStroke(emptyLayers(w, w), [{ x: 6, y: 8 }, { x: 15, y: 12 }], 3, ADD)
    const field = signedDistance(m)
    for (let y = 0; y < w; y++)
      for (let x = 0; x < w; x++) expect(distanceAt(field, x, y)).toBeCloseTo(bruteDistance(m, x, y), 3)
  })
  it('counts the edge of the photo as the edge of the mask', () => {
    const m = polygon(20, 20, rectQuad(0, 0, 20, 20))
    expect(distanceAt(signedDistance(m), 0, 10)).toBeCloseTo(-0.5, 3)
    expect(distanceAt(signedDistance(m), 10, 10)).toBeCloseTo(bruteDistance(m, 10, 10), 3)
  })
  it('keeps only the surroundings of a small mask, as far as the edge sliders reach', () => {
    const m = polygon(1440, 1920, rectQuad(700, 900, 30, 200))
    const field = signedDistance(m)
    const reach = MAX_GROW + MAX_FEATHER / 2
    expect(field.data.length).toBeLessThan((1440 * 1920) / 20)
    expect(distanceAt(field, 700 - reach, 1000)).toBeCloseTo(reach - 0.5, 3)
    expect(distanceAt(field, 715, 1100 + reach)).toBeCloseTo(reach + 0.5, 3)
    // The renderer repeats the border of the field for the rest of the photo, so none of it may be near the mask.
    const { x, y, width, height, data } = field
    for (let i = 0; i < data.length; i++) {
      const [u, v] = [i % width, Math.floor(i / width)]
      if (u === 0 || v === 0 || u === width - 1 || v === height - 1) expect(data[i]).toBeGreaterThan(reach + 8)
    }
    expect(x).toBeGreaterThan(0)
    expect(y).toBeGreaterThan(0)
    expect(distanceAt(field, 0, 0)).toBeGreaterThan(1000)
  })
  it('is far outside everywhere for an empty mask', () => {
    const field = signedDistance(emptyLayers(8, 8))
    expect(field.data.length).toBeGreaterThan(0)
    expect(Math.min(...field.data)).toBeGreaterThan(1000)
    expect(distanceAt(field, 0, 0)).toBeGreaterThan(1000)
  })
})

describe('history', () => {
  it('undoes, redoes, and drops redo after a new change', () => {
    let h = record(emptyHistory<number>(), 1)
    let value = 2
    ;[h, value] = undo(h, value)
    expect(value).toBe(1)
    ;[h, value] = redo(h, value)
    expect(value).toBe(2)
    ;[h, value] = undo(h, value)
    h = record(h, value)
    expect(redo(h, 5)[1]).toBe(5)
  })
})
