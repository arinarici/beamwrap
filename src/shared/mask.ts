import { adjugate, apply, applyRaw, isUsableQuad, rectQuad, unitToQuad } from './geometry'
import type { Pt, Quad } from './geometry'
import type { Size } from './surface'

/**
 * A mask is three layers the size of the photo: what the AI found and what was
 * drawn as shapes (0 or 1), with brush work on top, so that changing a shape
 * or adding clicks never wipes out the brush.
 */
export interface MaskLayers {
  width: number
  height: number
  auto: Uint8Array
  shapes: Uint8Array
  edits: Uint8Array
}

export const KEEP = 0
export const ADD = 1
export const ERASE = 2

let blank = new Uint8Array(0)

/** Layers never change in place, so all masks of a photo can start from the same blank one. */
export function emptyLayers(width: number, height: number): MaskLayers {
  if (blank.length !== width * height) blank = new Uint8Array(width * height)
  return { width, height, auto: blank, shapes: blank, edits: blank }
}

export function isFilled(m: MaskLayers, i: number): boolean {
  return m.edits[i] === KEEP ? (m.auto[i] | m.shapes[i]) !== 0 : m.edits[i] === ADD
}

/** The rows and columns a mask is in, without the last ones, and how many pixels it fills. */
interface Extent {
  left: number
  top: number
  right: number
  bottom: number
  size: number
}

const extents = new WeakMap<MaskLayers, Extent>()

function extentOf(m: MaskLayers): Extent {
  let e = extents.get(m)
  if (!e) {
    e = { left: m.width, top: m.height, right: 0, bottom: 0, size: 0 }
    for (let y = 0; y < m.height; y++)
      for (let x = 0; x < m.width; x++) {
        if (!isFilled(m, y * m.width + x)) continue
        if (x < e.left) e.left = x
        if (x >= e.right) e.right = x + 1
        if (y < e.top) e.top = y
        e.bottom = y + 1
        e.size++
      }
    extents.set(m, e)
  }
  return e
}

/** The smallest of `others` that covers most of `mask`: the object it was drawn on. */
export function drawnOn<M extends { layers: MaskLayers }>(mask: MaskLayers, others: M[]): M | null {
  let best: M | null = null
  let smallest = Infinity
  const { left, top, right, bottom, size: own } = extentOf(mask)
  for (const other of others) {
    const { size } = extentOf(other.layers)
    // Too small to cover half of it, or no better than what was found.
    if (size <= own / 2 || size >= smallest) continue
    let both = 0
    for (let y = top; y < bottom; y++)
      for (let i = y * mask.width + left; i < y * mask.width + right; i++)
        if (isFilled(mask, i) && isFilled(other.layers, i)) both++
    if (both > own / 2) [best, smallest] = [other, size]
  }
  return best
}

/** The tightest convex outline around the mask. Empty for an empty mask. */
export function outline(m: MaskLayers): Pt[] {
  const ends: Pt[] = []
  const { left, top, right, bottom } = extentOf(m)
  for (let y = top; y < bottom; y++) {
    let first = left
    while (first < right && !isFilled(m, y * m.width + first)) first++
    if (first === right) continue
    let last = right - 1
    while (!isFilled(m, y * m.width + last)) last--
    for (const x of [first, last + 1]) ends.push({ x, y }, { x, y: y + 1 })
  }
  return convexHull(ends)
}

function convexHull(points: Pt[]): Pt[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (list: Pt[]): Pt[] => {
    const chain: Pt[] = []
    for (const p of list) {
      while (chain.length > 1 && cross(chain.at(-2)!, chain.at(-1)!, p) <= 0) chain.pop()
      chain.push(p)
    }
    return chain.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

function cross(a: Pt, b: Pt, c: Pt): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

/** How much of the outline four corners must cover to count as four-cornered. */
const FOUR_CORNERED = 0.9

/**
 * Where the alignment points go for these masks. A wall, screen or box gets
 * its own four corners, even when photographed at an angle. Anything else,
 * such as a guitar, gets the rectangle around it.
 */
export function maskCorners(outlines: Pt[][]): Quad | null {
  const hull = convexHull(outlines.flat())
  if (hull.length < 3) return null
  const n = hull.length
  let area = 0
  for (let i = 1; i < n - 1; i++) area += cross(hull[0], hull[i], hull[i + 1])
  // The largest four-cornered shape inside: for each diagonal, the farthest point on either side.
  let best = 0
  let corners: Pt[] = []
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      let right = 0
      let left = 0
      let a = i
      let b = j
      for (let k = i + 1; k < j; k++) {
        const c = -cross(hull[i], hull[j], hull[k])
        if (c > right) [right, a] = [c, k]
      }
      for (let k = j + 1; k < n + i; k++) {
        const c = cross(hull[i], hull[j], hull[k % n])
        if (c > left) [left, b] = [c, k % n]
      }
      if (right + left > best) {
        best = right + left
        corners = [hull[i], hull[a], hull[j], hull[b]]
      }
    }
  if (best >= area * FOUR_CORNERED) {
    // The hull runs clockwise on screen, so only the starting corner is left to choose.
    const sums = corners.map((p) => p.x + p.y)
    const start = sums.indexOf(Math.min(...sums))
    const quad = [0, 1, 2, 3].map((k) => corners[(start + k) % 4]) as Quad
    if (isUsableQuad(quad, 0.02)) return quad
  }
  return rectAround(hull)
}

function rectAround(points: Pt[]): Quad {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return rectQuad(x, y, Math.max(...xs) - x, Math.max(...ys) - y)
}

/** How far a mask may stick out between its corners, as a share of its size, before that counts as a part of it. */
const RAGGED = 0.03

/**
 * Where the content of these masks goes: to their corners, or further where a part sticks out, such as the lamp on a
 * shelf. The points on the wall stay on the corners, which are easier to find there.
 */
export function maskFrame(outlines: Pt[][]): Quad | null {
  const corners = maskCorners(outlines)
  if (!corners) return null
  const toPhoto = unitToQuad(corners)
  const toFrame = adjugate(toPhoto)
  const points = outlines.flat()
  const [, , front] = applyRaw(toFrame, corners[0])
  const at = points.map((p) => applyRaw(toFrame, p))
  // Seen at a slant, a part may stick out so far that it would lie behind the viewer.
  if (at.some(([, , w]) => w * front <= 0)) return rectAround(points)
  const span = (axis: 0 | 1): [number, number] => {
    const all = at.map((p) => p[axis] / p[2])
    const [from, to] = [Math.min(...all), Math.max(...all)]
    return [from < -RAGGED ? from : 0, to > 1 + RAGGED ? to : 1]
  }
  const [left, right] = span(0)
  const [top, bottom] = span(1)
  if (!left && !top && right === 1 && bottom === 1) return corners
  const frame = rectQuad(left, top, right - left, bottom - top).map((p, i) => {
    const isMoved = p.x !== (i % 3 ? 1 : 0) || p.y !== (i > 1 ? 1 : 0)
    return isMoved ? apply(toPhoto, p) : corners[i]
  }) as Quad
  return isUsableQuad(frame, 0.02) ? frame : rectAround(points)
}

/** Paints a round brush along `path`. Returns new layers. */
export function paintStroke(m: MaskLayers, path: Pt[], radius: number, value: number): MaskLayers {
  const edits = m.edits.slice()
  const r = Math.max(radius, 0.5)
  for (let k = 0; k < path.length; k++) {
    const a = path[Math.max(k - 1, 0)]
    const b = path[k]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len2 = dx * dx + dy * dy
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - r))
    const x1 = Math.min(m.width - 1, Math.ceil(Math.max(a.x, b.x) + r))
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - r))
    const y1 = Math.min(m.height - 1, Math.ceil(Math.max(a.y, b.y) + r))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - a.x
        const py = y + 0.5 - a.y
        const t = len2 ? Math.min(Math.max((px * dx + py * dy) / len2, 0), 1) : 0
        const ex = px - t * dx
        const ey = py - t * dy
        if (ex * ex + ey * ey <= r * r) edits[y * m.width + x] = value
      }
  }
  return { ...m, edits }
}

/**
 * Fills the pinholes and drops the specks the AI leaves behind: any patch
 * smaller than `share` of the mask. Holes go first, so a dot inside a hole
 * joins the mask instead of being cut out of it.
 */
export function removeSpecks(mask: Uint8Array, width: number, height: number, share = 0.003): Uint8Array {
  let filled = 0
  for (const v of mask) filled += v ? 1 : 0
  const out = mask.slice()
  flipSmallPatches(out, width, height, 0, filled * share)
  flipSmallPatches(out, width, height, 1, filled * share)
  return out
}

function flipSmallPatches(mask: Uint8Array, width: number, height: number, value: number, smallest: number): void {
  const seen = new Uint8Array(mask.length)
  const patch = new Int32Array(mask.length)
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || mask[start] !== value) continue
    let count = 1
    patch[0] = start
    seen[start] = 1
    const visit = (j: number): void => {
      if (seen[j] || mask[j] !== value) return
      seen[j] = 1
      patch[count++] = j
    }
    for (let k = 0; k < count; k++) {
      const i = patch[k]
      const x = i % width
      if (x > 0) visit(i - 1)
      if (x < width - 1) visit(i + 1)
      if (i >= width) visit(i - width)
      if (i < width * (height - 1)) visit(i + width)
    }
    if (count < smallest) for (let k = 0; k < count; k++) mask[patch[k]] = value ? 0 : 1
  }
}

/** How far the edge sliders go, in photo pixels. */
export const MAX_GROW = 40
export const MAX_FEATHER = 80

/** Nothing drawn reaches further from the mask than the sliders at their ends, and an outline. */
const REACH = MAX_GROW + MAX_FEATHER / 2 + 16
const FAR = 1e4

/** Distances to a mask's edge, for the part of the photo that starts at `x`, `y`. Everything else is far outside. */
export interface DistanceField extends Box {
  data: Float32Array
}

/** A part of the photo, in its pixels. */
interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The part of the photo where a mask can show with these settings. The field covers what the sliders could need at
 * their ends. Sides that end with the photo stay, because there it is not known how much of that was cut off.
 */
export function shownBox({ x, y, width, height }: DistanceField, grow: number, feather: number, photo: Size): Box {
  const spare = MAX_GROW - Math.max(grow, 0) + (MAX_FEATHER - feather) / 2
  const [left, top] = [x > 0 ? x + spare : 0, y > 0 ? y + spare : 0]
  const right = x + width < photo.width ? x + width - spare : photo.width
  const bottom = y + height < photo.height ? y + height - spare : photo.height
  return { x: left, y: top, width: Math.max(right - left, 0), height: Math.max(bottom - top, 0) }
}

/** Distance at a pixel of the photo: negative inside the mask, positive outside. */
export function distanceAt({ x, y, width, height, data }: DistanceField, px: number, py: number): number {
  const [u, v] = [px - x, py - y]
  return u >= 0 && v >= 0 && u < width && v < height ? data[v * width + u] : FAR
}

/**
 * Signed distance to the mask edge in pixels: negative inside, positive
 * outside. Everything beyond the photo counts as outside. Covers the mask and
 * what is around it, so that small masks stay small in memory.
 */
export function signedDistance(m: MaskLayers): DistanceField {
  const e = extentOf(m)
  if (!e.size) return { x: 0, y: 0, width: 1, height: 1, data: new Float32Array([FAR]) }
  const x0 = Math.max(e.left - REACH, 0)
  const y0 = Math.max(e.top - REACH, 0)
  const width = Math.min(e.right + REACH, m.width) - x0
  const height = Math.min(e.bottom + REACH, m.height) - y0
  // One pixel more on every side, for what lies beyond the photo.
  const w = width + 2
  const h = height + 2
  const outside = new Float32Array(w * h)
  const inside = new Float32Array(w * h)
  const INF = 1e12
  outside.fill(INF)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (isFilled(m, (y + y0) * m.width + x + x0)) {
        const i = (y + 1) * w + x + 1
        outside[i] = 0
        inside[i] = INF
      }
  squaredDistance(outside, w, h)
  squaredDistance(inside, w, h)
  const data = new Float32Array(width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y + 1) * w + x + 1
      data[y * width + x] = outside[i] > 0 ? Math.sqrt(outside[i]) - 0.5 : 0.5 - Math.sqrt(inside[i])
    }
  return { x: x0, y: y0, width, height, data }
}

/** Exact Euclidean distance transform (Felzenszwalb & Huttenlocher), in place. */
function squaredDistance(f: Float32Array, w: number, h: number): void {
  const n = Math.max(w, h)
  const line = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  const pass = (start: number, stride: number, count: number): void => {
    for (let q = 0; q < count; q++) line[q] = f[start + q * stride]
    let k = 0
    v[0] = 0
    z[0] = -Infinity
    z[1] = Infinity
    for (let q = 1; q < count; q++) {
      let s = 0
      for (;;) {
        const p = v[k]
        s = (line[q] + q * q - line[p] - p * p) / (2 * (q - p))
        if (s > z[k]) break
        k--
      }
      k++
      v[k] = q
      z[k] = s
      z[k + 1] = Infinity
    }
    k = 0
    for (let q = 0; q < count; q++) {
      while (z[k + 1] < q) k++
      const d = q - v[k]
      f[start + q * stride] = d * d + line[v[k]]
    }
  }
  for (let x = 0; x < w; x++) pass(x, w, h)
  for (let y = 0; y < h; y++) pass(y * w, 1, w)
}
