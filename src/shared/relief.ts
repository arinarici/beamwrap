import type { Size } from './surface'

/** The shape of what a mask covers: which way each spot faces, and how near it is. */
export interface Relief extends Size {
  /** Where it sits in the photo, in shares of the photo: left, top, width, height. */
  box: [number, number, number, number]
  /** Four numbers per pixel: facing right, facing up, nearness 0..1, and 1 inside the mask. */
  data: Float32Array
}

/** How steep the steeper parts look. The real scale cannot be told from one photo. */
const STEEP = 0.75
/** Slopes below this share of the scene's depth across the picture are the AI's own unevenness, not relief. */
const FLAT = 0.7

/**
 * Turns the AI's nearness (inverse distance, in no particular unit) into
 * relief. Only pixels marked `inside` count, so nothing of the background
 * leaks in along the edge.
 */
export function reliefFrom(near: Float32Array, inside: Uint8Array, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height * 4)
  const values = near.filter((_, i) => inside[i]).sort()
  if (values.length < 16) {
    for (let i = 0; i < width * height; i++) out.set([0, 0, 0.5, inside[i]], i * 4)
    return out
  }
  const low = values[Math.floor(values.length * 0.02)]
  const high = values[Math.floor(values.length * 0.98)]
  const smooth = blur(fillOutside(near, inside, width, height), width, height)
  const tilt = planeSlope(smooth, inside, width, height)

  const slopes = new Float32Array(width * height * 2)
  const steepness: number[] = []
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const x0 = Math.max(x - 1, 0), x1 = Math.min(x + 1, width - 1)
      const y0 = Math.max(y - 1, 0), y1 = Math.min(y + 1, height - 1)
      // A flat surface seen at an angle is a slope in the photo. Taking it out leaves the shape itself.
      const dx = (smooth[y * width + x1] - smooth[y * width + x0]) / (x1 - x0) - tilt.x
      const dy = (smooth[y1 * width + x] - smooth[y0 * width + x]) / (y1 - y0) - tilt.y
      slopes[i * 2] = dx
      slopes[i * 2 + 1] = dy
      if (inside[i]) steepness.push(Math.hypot(dx, dy))
    }
  steepness.sort((a, b) => a - b)
  let nearest = -Infinity
  let farthest = Infinity
  for (const v of near) {
    nearest = Math.max(nearest, v)
    farthest = Math.min(farthest, v)
  }
  const noise = (FLAT * (nearest - farthest)) / Math.max(width, height)
  const strength = STEEP / Math.max(steepness[Math.floor(steepness.length * 0.85)], noise, 1e-9)
  for (let i = 0; i < width * height; i++) {
    const sx = -slopes[i * 2] * strength
    const sy = slopes[i * 2 + 1] * strength
    const length = Math.hypot(sx, sy, 1)
    out[i * 4] = sx / length
    out[i * 4 + 1] = sy / length
    out[i * 4 + 2] = high > low ? Math.min(Math.max((smooth[i] - low) / (high - low), 0), 1) : 0.5
    out[i * 4 + 3] = inside[i]
  }
  return out
}

/** A made-up object, a hill with a bowl in its top, to show effects on before there is a real one. */
export function sampleRelief(): Relief {
  const width = 144
  const height = 96
  const near = new Float32Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const r = Math.hypot((i % width) - width / 2 + 0.5, Math.floor(i / width) - height / 2 + 0.5) / (height / 2)
    near[i] = 1.6 / (1 + 0.5 * r * r) - 0.6 * Math.exp(-((r / 0.42) ** 4))
  }
  return { width, height, box: [0, 0, 1, 1], data: reliefFrom(near, new Uint8Array(near.length).fill(1), width, height) }
}

/** Continues the values inside the mask smoothly over the rest of the picture. */
function fillOutside(values: Float32Array, inside: Uint8Array, width: number, height: number): Float32Array {
  const weight = Float32Array.from(inside)
  if (width <= 1 && height <= 1) return values
  // Averages at half the size reach twice as far, so a few rounds bridge any gap.
  const w = Math.ceil(width / 2)
  const h = Math.ceil(height / 2)
  const sums = new Float32Array(w * h)
  const counts = new Float32Array(w * h)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const j = (y >> 1) * w + (x >> 1)
      sums[j] += values[i] * weight[i]
      counts[j] += weight[i]
    }
  const known = new Uint8Array(w * h)
  for (let j = 0; j < w * h; j++)
    if (counts[j]) {
      sums[j] /= counts[j]
      known[j] = 1
    }
  const coarse = known.includes(0) ? fillOutside(sums, known, w, h) : sums
  const out = values.slice()
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!inside[i]) out[i] = sampleAt(coarse, w, h, x / 2 - 0.25, y / 2 - 0.25)
    }
  return out
}

function sampleAt(values: Float32Array, width: number, height: number, x: number, y: number): number {
  const cx = Math.min(Math.max(x, 0), width - 1)
  const cy = Math.min(Math.max(y, 0), height - 1)
  const x0 = Math.floor(cx), y0 = Math.floor(cy)
  const x1 = Math.min(x0 + 1, width - 1), y1 = Math.min(y0 + 1, height - 1)
  const fx = cx - x0, fy = cy - y0
  const top = values[y0 * width + x0] * (1 - fx) + values[y0 * width + x1] * fx
  const bottom = values[y1 * width + x0] * (1 - fx) + values[y1 * width + x1] * fx
  return top * (1 - fy) + bottom * fy
}

/** A soft blur. The AI answers in coarse steps, and slopes would turn those into bumps. */
function blur(values: Float32Array, width: number, height: number): Float32Array {
  const radius = Math.max(1, Math.round(Math.max(width, height) / 150))
  let from = values
  for (let round = 0; round < 3; round++) from = boxBlur(boxBlur(from, width, height, radius, true), width, height, radius, false)
  return from
}

function boxBlur(values: Float32Array, width: number, height: number, radius: number, across: boolean): Float32Array {
  const out = new Float32Array(values.length)
  const [lines, length, stride, step] = across ? [height, width, width, 1] : [width, height, 1, width]
  const size = 2 * radius + 1
  for (let line = 0; line < lines; line++) {
    const value = (k: number): number => values[line * stride + k * step]
    // Beyond the picture the slope goes on, so that its border does not flatten out.
    const at = (k: number): number =>
      k < 0 ? 2 * value(0) - value(-k) : k < length ? value(k) : 2 * value(length - 1) - value(2 * length - 2 - k)
    let sum = 0
    for (let k = -radius; k <= radius; k++) sum += at(k)
    for (let k = 0; k < length; k++) {
      out[line * stride + k * step] = sum / size
      sum += at(k + radius + 1) - at(k - radius)
    }
  }
  return out
}

/** The slope of the flat plane that fits the values inside the mask best. */
function planeSlope(values: Float32Array, inside: Uint8Array, width: number, height: number): { x: number; y: number } {
  let n = 0, mx = 0, my = 0, mv = 0
  for (let i = 0; i < width * height; i++)
    if (inside[i]) {
      n++
      mx += i % width
      my += Math.floor(i / width)
      mv += values[i]
    }
  mx /= n
  my /= n
  mv /= n
  let xx = 0, xy = 0, yy = 0, xv = 0, yv = 0
  for (let i = 0; i < width * height; i++)
    if (inside[i]) {
      const x = (i % width) - mx, y = Math.floor(i / width) - my, v = values[i] - mv
      xx += x * x
      xy += x * y
      yy += y * y
      xv += x * v
      yv += y * v
    }
  const det = xx * yy - xy * xy
  if (det < 1e-6) return { x: 0, y: 0 }
  return { x: (xv * yy - yv * xy) / det, y: (yv * xx - xv * xy) / det }
}
