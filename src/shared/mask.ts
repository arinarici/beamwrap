import { rectQuad } from './geometry'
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

export function bounds(m: MaskLayers): { x: number; y: number; w: number; h: number } | null {
  let x0 = m.width
  let y0 = m.height
  let x1 = -1
  let y1 = -1
  for (let y = 0, i = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++, i++)
      if (isFilled(m, i)) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        y1 = y
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

export function unionQuad(rects: { x: number; y: number; w: number; h: number }[]): Quad | null {
  if (!rects.length) return null
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.w))
  const bottom = Math.max(...rects.map((r) => r.y + r.h))
  return rectQuad(x, y, right - x, bottom - y)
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
