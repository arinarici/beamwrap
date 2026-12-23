import { isUsableQuad, rectQuad } from './geometry'
import type { Pt, Quad } from './geometry'

/**
 * A mask is two layers the size of the photo: what the AI found (0 or 1), and
 * hand edits on top, so more clicks never wipe out brush work.
 */
export interface MaskLayers {
  width: number
  height: number
  auto: Uint8Array
  edits: Uint8Array
}

export const KEEP = 0
export const ADD = 1
export const ERASE = 2

export function emptyLayers(width: number, height: number): MaskLayers {
  return { width, height, auto: new Uint8Array(width * height), edits: new Uint8Array(width * height) }
}

export function isFilled(m: MaskLayers, i: number): boolean {
  return m.edits[i] === KEEP ? m.auto[i] !== 0 : m.edits[i] === ADD
}

/** The tightest convex outline around the mask. Empty for an empty mask. */
export function outline(m: MaskLayers): Pt[] {
  const ends: Pt[] = []
  for (let y = 0; y < m.height; y++) {
    let first = 0
    while (first < m.width && !isFilled(m, y * m.width + first)) first++
    if (first === m.width) continue
    let last = m.width - 1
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
  const xs = hull.map((p) => p.x)
  const ys = hull.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return rectQuad(x, y, Math.max(...xs) - x, Math.max(...ys) - y)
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

/** Fills a polygon (even-odd rule). Returns new layers. */
export function paintPolygon(m: MaskLayers, polygon: Pt[], value: number): MaskLayers {
  const edits = m.edits.slice()
  for (let y = 0; y < m.height; y++) {
    const cy = y + 0.5
    const xs: number[] = []
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i]
      const b = polygon[j]
      if (a.y > cy !== b.y > cy) xs.push(a.x + ((cy - a.y) / (b.y - a.y)) * (b.x - a.x))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - 0.5))
      const to = Math.min(m.width, Math.ceil(xs[k + 1] - 0.5))
      if (to > from) edits.fill(value, y * m.width + from, y * m.width + to)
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

/**
 * Largest radius stored. Growing, feathering and outlines all read distances,
 * and none of them reaches further than this.
 */
const FAR = 1e4

/**
 * Signed distance to the mask edge in pixels: negative inside, positive
 * outside. Everything beyond the photo counts as outside.
 */
export function signedDistance(m: MaskLayers): Float32Array {
  const w = m.width + 2
  const h = m.height + 2
  const outside = new Float32Array(w * h)
  const inside = new Float32Array(w * h)
  const INF = 1e12
  outside.fill(INF)
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++)
      if (isFilled(m, y * m.width + x)) {
        const i = (y + 1) * w + x + 1
        outside[i] = 0
        inside[i] = INF
      }
  squaredDistance(outside, w, h)
  squaredDistance(inside, w, h)
  const out = new Float32Array(m.width * m.height)
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const i = (y + 1) * w + x + 1
      const d = outside[i] > 0 ? Math.sqrt(outside[i]) - 0.5 : 0.5 - Math.sqrt(inside[i])
      out[y * m.width + x] = Math.min(Math.max(d, -FAR), FAR)
    }
  return out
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
