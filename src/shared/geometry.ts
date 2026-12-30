/** Plane geometry for corner pinning. No DOM, no state. */

export interface Pt {
  x: number
  y: number
}

/** Top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt]

/** Row-major 3x3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number]

export function multiply(a: Mat3, b: Mat3): Mat3 {
  const out = new Array(9) as Mat3
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]
  return out
}

/** Inverse up to scale, which is all a homography needs. */
export function adjugate(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m
  return [
    e * i - f * h, c * h - b * i, b * f - c * e,
    f * g - d * i, a * i - c * g, c * d - a * f,
    d * h - e * g, b * g - a * h, a * e - b * d
  ]
}

/** Homogeneous result: divide x and y by w to get the point. */
export function applyRaw(m: Mat3, p: Pt): [number, number, number] {
  return [
    m[0] * p.x + m[1] * p.y + m[2],
    m[3] * p.x + m[4] * p.y + m[5],
    m[6] * p.x + m[7] * p.y + m[8]
  ]
}

export function apply(m: Mat3, p: Pt): Pt {
  const [x, y, w] = applyRaw(m, p)
  return { x: x / w, y: y / w }
}

/** Homography taking the unit square (TL, TR, BR, BL) to `q`. */
export function unitToQuad(q: Quad): Mat3 {
  const [p0, p1, p2, p3] = q
  const sx = p0.x - p1.x + p2.x - p3.x
  const sy = p0.y - p1.y + p2.y - p3.y
  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  return [
    p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x,
    p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y,
    g, h, 1
  ]
}

/** Homography from `src` to `dst`, signed so that w is positive inside `src`. */
export function quadToQuad(src: Quad, dst: Quad): Mat3 {
  const m = multiply(unitToQuad(dst), adjugate(unitToQuad(src)))
  const [, , w] = applyRaw(m, centroid(src))
  return (w < 0 ? m.map((v) => -v) : m) as Mat3
}

export function centroid(q: Quad): Pt {
  return { x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 }
}

export function rectQuad(x: number, y: number, w: number, h: number): Quad {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h }
  ]
}

/** Width over height, from the average length of opposite sides. */
export function quadAspect([a, b, c, d]: Quad): number {
  const side = (p: Pt, q: Pt): number => Math.hypot(p.x - q.x, p.y - q.y)
  return (side(a, b) + side(d, c)) / (side(a, d) + side(b, c))
}

/**
 * Cuts a quad into cells the way its own perspective does, in reading order.
 * `outset` stretches the outer cells past the quad, as a share of its size.
 * As `bricks`, every other row is shifted by half a cell and has half a one
 * at both ends.
 */
export function cellQuads(q: Quad, columns: number, rows: number, outset = 0, bricks = false): Quad[] {
  const m = unitToQuad(q)
  const cuts = (n: number, shifted: boolean): number[] => [
    -outset,
    ...Array.from({ length: shifted ? n : n - 1 }, (_, k) => (k + (shifted ? 0.5 : 1)) / n),
    1 + outset
  ]
  const across = cuts(rows, false)
  return across.slice(1).flatMap((bottom, r) => {
    const down = cuts(columns, bricks && r % 2 === 1)
    return down.slice(1).map(
      (right, c) => rectQuad(down[c], across[r], right - down[c], bottom - across[r]).map((p) => apply(m, p)) as Quad
    )
  })
}

/** How wide and high a quad is, from the middle of one side to the middle of the other. */
export function quadSize([a, b, c, d]: Quad): { width: number; height: number } {
  return {
    width: Math.hypot(b.x + c.x - a.x - d.x, b.y + c.y - a.y - d.y) / 2,
    height: Math.hypot(d.x + c.x - a.x - b.x, d.y + c.y - a.y - b.y) / 2
  }
}

/** The same quad with every side moved in by about `by`, which has to be less than half its size. */
export function insetQuad(q: Quad, by: number): Quad {
  const { width, height } = quadSize(q)
  const x = by / width
  const y = by / height
  const m = unitToQuad(q)
  return rectQuad(x, y, 1 - 2 * x, 1 - 2 * y).map((p) => apply(m, p)) as Quad
}

/**
 * A quad can be corner-pinned only while it is strictly convex. `minTurn`
 * rejects quads that are nearly flat, relative to their own size.
 */
export function isUsableQuad(q: Quad, minTurn = 0.002): boolean {
  const xs = q.map((p) => p.x)
  const ys = q.map((p) => p.y)
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  if (!(size > 1e-6)) return false
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i]
    const b = q[(i + 1) % 4]
    const c = q[(i + 2) % 4]
    const turn = ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) / (size * size)
    if (Math.abs(turn) < minTurn) return false
    if (sign && Math.sign(turn) !== sign) return false
    sign = Math.sign(turn)
  }
  return true
}
