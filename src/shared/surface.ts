import { adjugate, apply, applyRaw, isUsableQuad, quadToQuad, rectQuad, unitToQuad } from './geometry'
import type { Mat3, Pt, Quad } from './geometry'

export type GridSize = 0 | 4 | 6

/**
 * How part of the photo lands on the projector.
 *
 * `src` is in photo pixels, `dst` in projector space (0..1 on both axes).
 * The four pairs define a homography. `offsets` bends it further: one offset
 * per grid point, in projector space, so moving a corner carries the bend along.
 */
export interface Surface {
  src: Quad
  dst: Quad
  grid: GridSize
  /** (grid + 1)^2 entries, row by row. Empty when grid is 0. */
  offsets: Pt[]
  /** False until the user moves something. Until then the app keeps it fitted. */
  touched: boolean
  /** True once the user has placed the photo points by hand. */
  manual?: boolean
}

export type PointId = `c${number}` | `g${number}`

export interface Size {
  width: number
  height: number
}

const ZERO: Pt = { x: 0, y: 0 }

export function flatOffsets(grid: GridSize): Pt[] {
  return grid ? Array.from({ length: (grid + 1) ** 2 }, () => ZERO) : []
}

/** Bend at (u, v), bilinear between grid points and held constant outside the grid. */
function offsetAt(s: Surface, u: number, v: number): Pt {
  if (!s.grid) return ZERO
  const n = s.grid
  const gx = Math.min(Math.max(u, 0), 1) * n
  const gy = Math.min(Math.max(v, 0), 1) * n
  const x0 = Math.min(Math.floor(gx), n - 1)
  const y0 = Math.min(Math.floor(gy), n - 1)
  const fx = gx - x0
  const fy = gy - y0
  const at = (x: number, y: number): Pt => s.offsets[y * (n + 1) + x]
  const mix = (k: 'x' | 'y'): number =>
    (at(x0, y0)[k] * (1 - fx) + at(x0 + 1, y0)[k] * fx) * (1 - fy) +
    (at(x0, y0 + 1)[k] * (1 - fx) + at(x0 + 1, y0 + 1)[k] * fx) * fy
  return { x: mix('x'), y: mix('y') }
}

export interface Warper {
  /** Photo pixel to homogeneous projector position (x*w, y*w, w). */
  raw(p: Pt): [number, number, number]
  point(p: Pt): Pt
  /** Projector position to photo pixel. */
  back(p: Pt): Pt
}

export function warper(s: Surface): Warper {
  const h: Mat3 = quadToQuad(s.src, s.dst)
  const toUnit = adjugate(unitToQuad(s.src))
  const raw = (p: Pt): [number, number, number] => {
    const [x, y, w] = applyRaw(h, p)
    if (!s.grid) return [x, y, w]
    const uv = apply(toUnit, p)
    const o = offsetAt(s, uv.x, uv.y)
    return [x + o.x * w, y + o.y * w, w]
  }
  const point = (p: Pt): Pt => {
    const [x, y, w] = raw(p)
    return { x: x / w, y: y / w }
  }
  const unpin = adjugate(h)
  const back = (p: Pt): Pt => {
    let photo = apply(unpin, p)
    if (!s.grid) return photo
    // The bend has no inverse formula: aim, see how far off it lands, correct the aim.
    let aim = p
    for (let i = 0; i < 12; i++) {
      const hit = point(photo)
      aim = { x: aim.x + p.x - hit.x, y: aim.y + p.y - hit.y }
      photo = apply(unpin, aim)
    }
    return photo
  }
  return { raw, point, back }
}

function gridUv(grid: GridSize, i: number): Pt {
  return { x: (i % (grid + 1)) / grid, y: Math.floor(i / (grid + 1)) / grid }
}

/** Grid points that coincide with corners are dragged as corners. */
export function gridCorner(grid: GridSize, i: number): number {
  const n = grid
  return [0, n, (n + 1) ** 2 - 1, n * (n + 1)].indexOf(i)
}

export function surfacePoints(s: Surface): { id: PointId; at: Pt }[] {
  const corners = s.dst.map((at, i) => ({ id: `c${i}` as PointId, at }))
  if (!s.grid) return corners
  const h = unitToQuad(s.dst)
  const inner = s.offsets.flatMap((o, i) => {
    if (gridCorner(s.grid, i) >= 0) return []
    const p = apply(h, gridUv(s.grid, i))
    return [{ id: `g${i}` as PointId, at: { x: p.x + o.x, y: p.y + o.y } }]
  })
  return [...inner, ...corners]
}

/** What a point keeps from the edge of the view, and how far out the view goes. */
const ROOM = 0.04
const FAR = 3

/**
 * The part of projector space to show so that every point is in sight. It holds
 * the projector's own picture, 0..1, and grows in steps, so that it stays still
 * while a point moves a little.
 */
export function reachOf(points: Pt[]): { left: number; top: number; right: number; bottom: number } {
  const reach = (at: number[]): number => {
    const most = Math.max(...at)
    return most > 1 ? Math.min(Math.ceil((most + ROOM) * 10) / 10, FAR) : 1
  }
  return {
    left: 1 - reach(points.map((p) => 1 - p.x)),
    top: 1 - reach(points.map((p) => 1 - p.y)),
    right: reach(points.map((p) => p.x)),
    bottom: reach(points.map((p) => p.y))
  }
}

/** Grid lines in projector space, for drawing. */
export function surfaceLines(s: Surface): Pt[][] {
  const h = unitToQuad(s.dst)
  const n = s.grid || 1
  const steps = s.grid || 1
  const at = (u: number, v: number): Pt => {
    const p = apply(h, { x: u, y: v })
    const o = offsetAt(s, u, v)
    return { x: p.x + o.x, y: p.y + o.y }
  }
  const lines: Pt[][] = []
  for (let i = 0; i <= n; i++) {
    lines.push(Array.from({ length: steps + 1 }, (_, k) => at(k / steps, i / n)))
    lines.push(Array.from({ length: steps + 1 }, (_, k) => at(i / n, k / steps)))
  }
  return lines
}

/** Returns the surface unchanged when the move would fold the quad over. */
export function movePoint(s: Surface, id: PointId, to: Pt): Surface {
  const i = Number(id.slice(1))
  if (id[0] === 'c') {
    const dst = s.dst.map((p, k) => (k === i ? to : p)) as Quad
    return isUsableQuad(dst) ? { ...s, dst, touched: true } : s
  }
  if (!s.offsets[i]) return s
  const base = apply(unitToQuad(s.dst), gridUv(s.grid, i))
  const offsets = s.offsets.map((o, k) => (k === i ? { x: to.x - base.x, y: to.y - base.y } : o))
  return { ...s, offsets, touched: true }
}

/** New source corners or grid size, keeping the picture where it already is. */
export function rebuild(s: Surface, src: Quad, grid: GridSize): Surface {
  if (!isUsableQuad(src)) return s
  const w = warper(s)
  const dst = src.map((p) => w.point(p)) as Quad
  if (!isUsableQuad(dst)) return s
  const next: Surface = { ...s, src, dst, grid, offsets: flatOffsets(grid) }
  if (grid && s.grid) {
    const toPhoto = unitToQuad(src)
    const toOut = unitToQuad(dst)
    next.offsets = next.offsets.map((_, i) => {
      if (gridCorner(grid, i) >= 0) return ZERO
      const uv = gridUv(grid, i)
      const want = w.point(apply(toPhoto, uv))
      const base = apply(toOut, uv)
      return { x: want.x - base.x, y: want.y - base.y }
    })
  }
  return next
}

export function movePhotoPoint(s: Surface, i: number, to: Pt): Surface {
  const next = rebuild(s, s.src.map((p, k) => (k === i ? to : p)) as Quad, s.grid)
  return next === s ? s : { ...next, touched: true, manual: true }
}

/**
 * Moves the photo points onto `corners` without moving the picture. Leaves the
 * surface alone when that would undo something the user did by hand.
 */
export function followMask(s: Surface, corners: Quad): Surface {
  const bent = s.offsets.some((o) => Math.hypot(o.x, o.y) > 1e-6)
  const same = s.src.every((p, i) => p.x === corners[i].x && p.y === corners[i].y)
  return s.manual || bent || same ? s : rebuild(s, corners, s.grid)
}

/** Photo shown whole and undistorted, centred on the projector. */
export function fittedSurface(photo: Size, output: Size, src?: Quad): Surface {
  const scale = Math.min(output.width / photo.width, output.height / photo.height)
  const w = (photo.width * scale) / output.width
  const h = (photo.height * scale) / output.height
  const full: Surface = {
    src: rectQuad(0, 0, photo.width, photo.height),
    dst: rectQuad((1 - w) / 2, (1 - h) / 2, w, h),
    grid: 0,
    offsets: [],
    touched: false
  }
  return src ? rebuild(full, src, 0) : full
}
