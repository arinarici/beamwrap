import { describe, expect, it } from 'vitest'
import { apply, isUsableQuad, quadToQuad, rectQuad } from '../src/shared/geometry'
import type { Pt, Quad } from '../src/shared/geometry'
import { fittedSurface, followMask, movePhotoPoint, movePoint, reachOf, rebuild, surfacePoints, warper } from '../src/shared/surface'

const near = (a: Pt, b: Pt, eps = 1e-6): void => {
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(eps)
}
const skewed: Quad = [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.1 }, { x: 0.9, y: 0.95 }, { x: 0.15, y: 0.7 }]
const photo = { width: 1600, height: 1200 }
const output = { width: 1920, height: 1080 }
const samples = [{ x: 400, y: 300 }, { x: 800, y: 600 }, { x: 1200, y: 900 }]

describe('homography', () => {
  it('sends every corner to its target', () => {
    const src = rectQuad(100, 50, 600, 900)
    const h = quadToQuad(src, skewed)
    src.forEach((p, i) => near(apply(h, p), skewed[i]))
  })
  it('keeps straight lines straight and is not affine', () => {
    const h = quadToQuad(rectQuad(0, 0, 1, 1), skewed)
    const [a, b, c] = [0, 0.5, 1].map((t) => apply(h, { x: t, y: t }))
    expect(Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))).toBeLessThan(1e-9)
    expect(Math.abs(b.x - (a.x + c.x) / 2)).toBeGreaterThan(1e-3)
  })
  it('rejects folded, flat and empty quads', () => {
    expect(isUsableQuad(skewed)).toBe(true)
    expect(isUsableQuad([skewed[1], skewed[0], skewed[2], skewed[3]])).toBe(false)
    expect(isUsableQuad([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 1 }])).toBe(false)
    expect(isUsableQuad(rectQuad(0, 0, 0, 0))).toBe(false)
  })
})

describe('surface', () => {
  it('fits the photo without distortion', () => {
    const s = fittedSurface(photo, output)
    const [a, b, , d] = s.dst
    const aspect = ((b.x - a.x) * output.width) / ((d.y - a.y) * output.height)
    expect(aspect).toBeCloseTo(photo.width / photo.height)
  })
  it('refuses a drag that would fold it', () => {
    const s = fittedSurface(photo, output)
    expect(movePoint(s, 'c0', { x: 0.95, y: 0.95 })).toBe(s)
  })
  it('shows as much around the projector as its points need, in steps', () => {
    const inside = [{ x: 0, y: 0 }, { x: 1, y: 1 }]
    expect(reachOf(inside)).toEqual({ left: 0, top: 0, right: 1, bottom: 1 })
    const view = reachOf([...inside, { x: 0.92, y: 1.3217 }, { x: -0.21, y: 0.5 }])
    expect(view.bottom).toBeCloseTo(1.4)
    expect(view.left).toBeCloseTo(-0.3)
    expect([view.top, view.right]).toEqual([0, 1])
    expect(reachOf([{ x: 0.92, y: 1.3227 }]).bottom).toBe(view.bottom)
    expect(reachOf([{ x: 50, y: -50 }])).toEqual({ left: 0, top: -2, right: 3, bottom: 1 })
  })
  it('keeps the picture still when photo points move', () => {
    let s = fittedSurface(photo, output)
    skewed.forEach((p, i) => (s = movePoint(s, `c${i}`, p)))
    const moved = movePhotoPoint(s, 2, { x: 1300, y: 1000 })
    expect(moved.src[2]).toEqual({ x: 1300, y: 1000 })
    samples.forEach((p) => near(warper(moved).point(p), warper(s).point(p)))
  })
  it('follows a new mask after aligning, without moving the picture', () => {
    let s = fittedSurface(photo, output)
    skewed.forEach((p, i) => (s = movePoint(s, `c${i}`, p)))
    const corners: Quad = [{ x: 300, y: 200 }, { x: 900, y: 250 }, { x: 950, y: 700 }, { x: 280, y: 720 }]
    const followed = followMask(s, corners)
    expect(followed.src).toEqual(corners)
    samples.forEach((p) => near(warper(followed).point(p), warper(s).point(p)))
  })
  it('leaves hand-placed points and bends alone', () => {
    const corners = rectQuad(300, 200, 500, 400)
    const placed = movePhotoPoint(fittedSurface(photo, output), 0, { x: 50, y: 60 })
    expect(followMask(placed, corners)).toBe(placed)
    const flat = fittedSurface(photo, output)
    const bent = movePoint(rebuild(flat, flat.src, 4), 'g12', { x: 0.55, y: 0.6 })
    expect(followMask(bent, corners)).toBe(bent)
  })
  it('does not move anything when a grid is switched on', () => {
    const s = movePoint(fittedSurface(photo, output), 'c1', { x: 0.7, y: 0.2 })
    const g = rebuild(s, s.src, 4)
    expect(surfacePoints(g)).toHaveLength(25)
    samples.forEach((p) => near(warper(g).point(p), warper(s).point(p)))
  })
  it('bends locally: a grid point lands where dropped, corners stay', () => {
    const s = rebuild(fittedSurface(photo, output), fittedSurface(photo, output).src, 4)
    const bent = movePoint(s, 'g12', { x: 0.55, y: 0.6 })
    near(warper(bent).point({ x: 800, y: 600 }), { x: 0.55, y: 0.6 })
    s.src.forEach((p, i) => near(warper(bent).point(p), s.dst[i]))
  })
  it('keeps the bend at grid points when refining 4x4 to 6x6', () => {
    let s = fittedSurface(photo, output)
    s = movePoint(rebuild(s, s.src, 4), 'g12', { x: 0.55, y: 0.6 })
    near(warper(rebuild(s, s.src, 6)).point({ x: 800, y: 600 }), { x: 0.55, y: 0.6 })
  })
})
