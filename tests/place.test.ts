import { describe, expect, it } from 'vitest'
import { cellQuads, insetQuad, quadSize, rectQuad } from '../src/shared/geometry'
import type { Pt, Quad } from '../src/shared/geometry'
import {
  allowedStep, boxCorners, boxPoint, direction, gameBox, inBox, movedPlace, pictureBox, placeOf, resizedPlace, sideBySide, stretchedPlace, textBox, textRoom, turnedBy,
  turnedRoom, withPlace, withSide, withTurn
} from '../src/shared/place'
import type { Box } from '../src/shared/place'
import { turnOf } from '../src/shared/content'
import type { Content, TextContent } from '../src/shared/content'
import { flatOffsets, warper } from '../src/shared/surface'

const start = { x: 0, y: 0, zoom: 1 }
const text: TextContent = { kind: 'text', text: '', font: '', color: '', size: 1, scroll: 'off', speed: 1 }
const near = (a: Pt, b: Pt): void => {
  expect(a.x).toBeCloseTo(b.x, 5)
  expect(a.y).toBeCloseTo(b.y, 5)
}

describe('pictures in a mask', () => {
  it('shows all of a picture, or fills the mask', () => {
    expect(pictureBox('fit', undefined, 2, 1)).toMatchObject({ x: 0.5, y: 0.5, w: 0.5, h: 1 })
    expect(pictureBox('fill', undefined, 2, 1)).toMatchObject({ x: 0.5, y: 0.5, w: 1, h: 2 })
    expect(pictureBox('fit', undefined, 1, 2)).toMatchObject({ x: 0.5, y: 0.5, w: 1, h: 0.5 })
    expect(pictureBox('fill', undefined, 1, 2)).toMatchObject({ x: 0.5, y: 0.5, w: 2, h: 1 })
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

describe('turned pictures', () => {
  const place = { x: 0.1, y: -0.05, zoom: 0.6 }
  /** Real lengths, in mask heights. */
  const gap = (b: Box, p: Pt, q: Pt): number => Math.hypot((p.x - q.x) * b.aspect, p.y - q.y)

  it('keep their size and stay rectangles', () => {
    const straight = pictureBox('fit', place, 1.8, 1.5)
    const b = pictureBox('fit', { ...place, turn: 33 }, 1.8, 1.5)
    const [p, q, r, s] = boxCorners(b)
    const [p0, q0, , s0] = boxCorners(straight)
    expect(gap(b, p, q)).toBeCloseTo(gap(b, p0, q0))
    expect(gap(b, p, s)).toBeCloseTo(gap(b, p0, s0))
    expect(gap(b, p, r)).toBeCloseTo(gap(b, q, s))
    expect(q.y).toBeGreaterThan(p.y)
  })
  it('stand on their side after a quarter turn', () => {
    const b = pictureBox('fit', { x: 0, y: 0, zoom: 1, turn: 90 }, 2, 2)
    near(boxCorners(b)[0], { x: 0.75, y: -0.5 })
    expect(inBox(b, { x: 0.5, y: 1.4 })).toBe(true)
    expect(inBox(b, { x: 0.8, y: 0.5 })).toBe(false)
  })
  it('fill the whole mask at any angle', () => {
    for (let turn = -180; turn <= 180; turn += 7.5) {
      const b = pictureBox('fill', { x: 0, y: 0, zoom: 1.0001, turn }, 1.7, 0.8)
      for (const x of [0, 1]) for (const y of [0, 1]) expect(inBox(b, { x, y }), `${turn}`).toBe(true)
    }
  })
  it('keep their angle when moved or resized, with the opposite corner still', () => {
    const start = { ...place, turn: 20 }
    const b = pictureBox('fit', start, 1.8, 1.5)
    expect(movedPlace(start, b, { x: 0.13, y: 0.11 }).turn).toBe(20)
    const smaller = resizedPlace(start, b, 1, boxPoint(b, 0.5, -0.5))
    expect(smaller).toMatchObject({ turn: 20 })
    expect(smaller.zoom).toBeCloseTo(0.45)
    near(boxCorners(pictureBox('fit', smaller, 1.8, 1.5))[3], boxCorners(b)[3])
  })
  it('snap to the edges of the mask on their side too', () => {
    const start = { x: 0, y: 0, zoom: 0.5, turn: 90 }
    const b = pictureBox('fit', start, 2, 2)
    // Half as wide as the mask is high, so 0.125 of the mask to either side.
    expect(movedPlace(start, b, { x: 0.38, y: 0 }).x).toBeCloseTo(0.375)
  })
  it('turn with the pointer and settle on quarter turns', () => {
    const at = (b: Box, turn: number): Pt => boxPoint({ ...b, turn }, 0, -1)
    const b = pictureBox('fit', { ...place, turn: 10 }, 1.8, 1.5)
    for (const [to, want] of [[40.2, 40], [2, 0], [92, 90], [-88, -90], [179, 180], [-170, -170], [200, -160]])
      expect(turnedBy(b, at(b, 10), at(b, to)), `${to}`).toBe(want)
  })
  it('text gets the room the mask has in its direction', () => {
    expect(textRoom(0, 1.6)).toEqual([1.6, 1])
    const [long, tall] = textRoom(90, 1.6)
    expect(long).toBeCloseTo(1)
    expect(tall).toBeCloseTo(1.6)
    for (const turn of [10, 45, 80, 135]) for (const i of [-0.999, 0.999]) {
      const end = boxPoint(textBox({ ...text, turn }, textRoom(turn, 1.6)[0], 0.1, 1.6), i, 0)
      expect(Math.min(end.x, end.y, 1 - end.x, 1 - end.y), `${turn}`).toBeGreaterThan(0)
    }
  })
  it('text stands on a side of its mask, and moves from there', () => {
    const at = (more: Partial<TextContent>): Box => textBox({ ...text, ...more }, 0.4, 0.2, 2)
    expect(at({})).toMatchObject({ x: 0.5, y: 0.5, w: 0.2, h: 0.2 })
    near(boxPoint(at({ side: 'left' }), -1, 0), { x: 0.03, y: 0.5 })
    near(boxPoint(at({ side: 'right' }), 1, 0), { x: 0.97, y: 0.5 })
    near(boxPoint(at({ side: 'left', turn: 90 }), -1, 0), { x: 0.5, y: 0.03 })
    near(at({ x: 0.1, y: -0.2 }), { x: 0.6, y: 0.3 })
    near(at({ x: 0.1, y: -0.2, turn: 33 }), { x: 0.6, y: 0.3 })
    near(boxPoint(at({ x: 0.1, y: -0.2, side: 'left' }), -1, 0), { x: 0.13, y: 0.3 })
  })
  it('moved text snaps with its own edges, wherever it started', () => {
    const left: TextContent = { ...text, side: 'left', x: 0.1 }
    const box = textBox(left, 0.4, 0.2, 2)
    const moved = withPlace(left, movedPlace(placeOf(left, 2)!, box, { x: 0.665, y: 0.21 }))
    near(boxPoint(textBox(moved as TextContent, 0.4, 0.2, 2), 1, 0), { x: 1, y: 0.71 })
    const back = withPlace(text, movedPlace({ x: 0.1, y: 0.7, zoom: 1 }, textBox({ ...text, x: 0.1, y: 0.7 }, 0.4, 0.2, 2), { x: -0.103, y: -0.695 }))
    expect(JSON.stringify(back)).toBe(JSON.stringify(text))
  })
  it('scrolling text only moves across', () => {
    const scrolls: TextContent = { ...text, scroll: 'left', x: 0.3, y: 0.2 }
    near(textBox(scrolls, 2, 0.2, 2), { x: 0.5, y: 0.7 })
    near(textBox({ ...scrolls, turn: 90 }, 1, 0.2, 2), { x: 0.8, y: 0.5 })
    near(allowedStep(scrolls, 2, { x: 0.3, y: 0.2 }), { x: 0, y: 0.2 })
    near(allowedStep(text, 2, { x: 0.3, y: 0.2 }), { x: 0.3, y: 0.2 })
    for (const turn of [20, 90, -130]) {
      const step = allowedStep({ ...scrolls, turn }, 2, { x: 0.3, y: 0.2 })
      expect(step.x * 2 * direction(turn)[0] + step.y * direction(turn)[1], `${turn}`).toBeCloseTo(0)
    }
  })
  it('text that scrolls up or down only moves along its lines, and keeps its side', () => {
    const scrolls: TextContent = { ...text, scroll: 'up', x: 0.1, y: 0.2 }
    near(textBox(scrolls, 0.4, 1, 2), { x: 0.6, y: 0.5 })
    near(boxPoint(textBox({ ...scrolls, x: 0, side: 'left' }, 0.4, 1, 2), -1, 0), { x: 0.03, y: 0.5 })
    near(allowedStep(scrolls, 2, { x: 0.3, y: 0.2 }), { x: 0.3, y: 0 })
    near(allowedStep({ ...scrolls, turn: 90 }, 2, { x: 0.3, y: 0.2 }), { x: 0, y: 0.2 })
  })
  it('a side is where text goes, at the height it was moved to', () => {
    expect(withSide({ ...text, x: 0.2, y: 0.3 }, 'right')).toEqual({ ...text, side: 'right', y: 0.3 })
    expect(withSide({ ...text, x: 0.2, y: 0.3, turn: -90, side: 'left' }, 'middle')).toEqual({ ...text, x: 0.2, turn: -90 })
  })
  it('a turned effect has room for the whole mask', () => {
    expect(turnedRoom(0, 1.6)).toEqual([1.6, 1])
    const [width, height] = turnedRoom(-90, 1.6)
    expect(width).toBeCloseTo(1)
    expect(height).toBeCloseTo(1.6)
    for (const turn of [10, 45, -80, 135]) {
      const [w, h] = turnedRoom(turn, 1.6)
      const box: Box = { x: 0.5, y: 0.5, w: w / 1.6, h, turn, aspect: 1.6 }
      for (const x of [0.001, 0.999]) for (const y of [0.001, 0.999]) expect(inBox(box, { x, y }), `${turn}`).toBe(true)
    }
  })
  it('straight leaves nothing behind in the project', () => {
    expect(turnOf(withTurn(text, 12))).toBe(12)
    expect(JSON.stringify(withTurn(withTurn(text, 12), 0))).toBe(JSON.stringify(text))
    const effect = { kind: 'effect' as const, effect: 'fire' as const, color: '', speed: 1, intensity: 1, size: 1 }
    expect(turnOf(withTurn(effect, -90))).toBe(-90)
    expect(JSON.stringify(withTurn(withTurn(effect, 12), 0))).toBe(JSON.stringify(effect))
    const image = { kind: 'image' as const, imageId: '', name: '', fit: 'fit' as const, place }
    expect(withTurn(image, -30)).toMatchObject({ place: { ...place, turn: -30 } })
    expect(turnOf(image)).toBe(0)
  })
})

describe('games in a mask', () => {
  const game = { kind: 'effect' as const, effect: 'snake' as const, color: '', speed: 1, intensity: 1, size: 1 }
  const resize = (c: Content, how: typeof resizedPlace, i: number, to: Pt): Content => withPlace(c, how(placeOf(c, 1.6)!, gameBox(c, 1.6), i, to))

  it('fill it at any angle until they are moved or resized', () => {
    expect(gameBox(game, 1.6)).toMatchObject({ x: 0.5, y: 0.5, w: 1, h: 1, turn: 0 })
    for (const turn of [10, 90, -135]) {
      const box = gameBox({ ...game, turn }, 1.6)
      for (const x of [0.001, 0.999]) for (const y of [0.001, 0.999]) expect(inBox(box, { x, y }), `${turn}`).toBe(true)
    }
    expect(placeOf({ ...game, effect: 'waves' }, 1.6)).toBeNull()
  })
  it('are resized in proportion, or width and height apart', () => {
    const half = gameBox(resize(game, resizedPlace, 2, { x: 0.5, y: 0.5 }), 1.6)
    expect([half.w, half.h]).toEqual([0.5, 0.5])
    const narrow = resize(game, stretchedPlace, 2, { x: 0.3, y: 0.99 })
    const box = gameBox(narrow, 1.6)
    expect(box.w).toBeCloseTo(0.3)
    expect(box.h, 'settles on the edge').toBeCloseTo(1)
    near(boxCorners(box)[0], { x: 0, y: 0 })
    const smaller = gameBox(resize(narrow, resizedPlace, 2, { x: 0.15, y: 0.5 }), 1.6)
    expect(smaller.w / smaller.h).toBeCloseTo(0.3)
    expect(gameBox(resize(game, stretchedPlace, 2, { x: -1, y: -1 }), 1.6).w).toBeGreaterThan(0)
  })
  it('stretch along their own sides when turned, with the opposite corner still', () => {
    const start = withPlace(game, { x: 0.1, y: 0, zoom: 0.5, stretch: 0.8, turn: 30 })
    const before = gameBox(start, 1.6)
    const after = gameBox(resize(start, stretchedPlace, 1, boxPoint(before, 1.5, -1)), 1.6)
    expect(after.turn).toBe(30)
    expect(after.w).toBeCloseTo(before.w * 1.25)
    expect(after.h).toBeCloseTo(before.h)
    near(boxCorners(after)[3], boxCorners(before)[3])
  })
  it('keep their angle in one place', () => {
    const turned = withTurn(withPlace(game, { x: 0, y: 0, zoom: 0.5 }), 20)
    expect(turned).toEqual({ ...game, turn: 20, place: { x: 0, y: 0, zoom: 0.5 } })
    expect(withPlace(turned, placeOf(turned, 1.6)!)).toEqual(turned)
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
  it('shifts every other row like bricks, with half ones at the ends', () => {
    const cells = cellQuads(rectQuad(0, 0, 40, 20), 4, 2, 0, true)
    expect(cells).toHaveLength(4 + 5)
    expect(cells.map((c) => Math.round(quadSize(c).width))).toEqual([10, 10, 10, 10, 5, 10, 10, 10, 5])
    near(insetQuad(cells[0], 2)[0], { x: 2, y: 2 })
    near(insetQuad(cells[0], 2)[2], { x: 8, y: 8 })
  })
})
