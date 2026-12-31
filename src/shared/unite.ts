import type { Pt } from './geometry'
import { emptyLayers, signedDistance } from './mask'
import { along, corner, edge, fillShapes, flatten, insertPoint, nearest } from './shape'
import type { Edge, PenPoint, Shape } from './shape'
import { clockwise } from './svg'
import { signedArea, trace } from './trace'

/** Closer than this, in photo pixels, two lines run along each other, and two points are the same. */
const TOUCH = 0.05
const SAME = 0.1
/** How far apart the crossings may be where several lines meet almost in one point. */
const LEAP = 1.5
/** Holes and specks that are smaller are left out. */
const LEAST = 4
/** Straight pieces a curve is looked at in, to find where it is crossed. */
const STEPS = 32

const gap = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y)

interface Line extends Edge {
  left: number
  right: number
  top: number
  bottom: number
  /** The straight pieces, one number more than there are pieces. */
  ts: number[]
  spots: Pt[]
}

function lineOf(points: PenPoint[], i: number): Line {
  const e = edge(points, i)
  const ts = e.straight ? [0, 1] : Array.from({ length: STEPS + 1 }, (_, k) => k / STEPS)
  const spots = ts.map((t) => along(e, t))
  const [xs, ys] = [spots.map((p) => p.x), spots.map((p) => p.y)]
  // A curve bulges a little beyond its straight pieces.
  const spare = e.straight ? TOUCH : 1 + TOUCH
  return {
    ...e, ts, spots,
    left: Math.min(...xs) - spare, right: Math.max(...xs) + spare, top: Math.min(...ys) - spare, bottom: Math.max(...ys) + spare
  }
}

const meet = (a: Line, b: Line): boolean => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
const holds = (l: Line, p: Pt): boolean => p.x >= l.left && p.x <= l.right && p.y >= l.top && p.y <= l.bottom

function closest(l: Line, p: Pt): { t: number; distance: number } {
  if (!l.straight) return nearest(l, p)
  const [dx, dy] = [l.b.x - l.a.x, l.b.y - l.a.y]
  const long = dx * dx + dy * dy
  const t = long ? Math.min(Math.max(((p.x - l.a.x) * dx + (p.y - l.a.y) * dy) / long, 0), 1) : 0
  return { t, distance: gap(along(l, t), p) }
}

/** Which way a line runs at `t`. */
function heading(e: Edge, t: number): Pt {
  const [a, b] = [along(e, Math.max(t - 0.001, 0)), along(e, Math.min(t + 0.001, 1))]
  return { x: b.x - a.x, y: b.y - a.y }
}

/** Where two lines cross, as shares of both. */
function crossings(a: Line, b: Line): [number, number][] {
  const found: [number, number][] = []
  for (let i = 0; i + 1 < a.spots.length; i++)
    for (let j = 0; j + 1 < b.spots.length; j++) {
      const [p, q, r, s] = [a.spots[i], a.spots[i + 1], b.spots[j], b.spots[j + 1]]
      const [ax, ay, bx, by] = [q.x - p.x, q.y - p.y, s.x - r.x, s.y - r.y]
      const across = ax * by - ay * bx
      if (Math.abs(across) < 1e-9 * (Math.abs(ax) + Math.abs(ay)) * (Math.abs(bx) + Math.abs(by))) continue
      const u = ((r.x - p.x) * by - (r.y - p.y) * bx) / across
      const v = ((r.x - p.x) * ay - (r.y - p.y) * ax) / across
      if (u < -1e-9 || u > 1 + 1e-9 || v < -1e-9 || v > 1 + 1e-9) continue
      let t = a.ts[i] + u * (a.ts[i + 1] - a.ts[i])
      let w = b.ts[j] + v * (b.ts[j + 1] - b.ts[j])
      // Curves cross close to where their straight pieces do.
      for (let k = 0; k < 6 && !(a.straight && b.straight); k++) {
        const [at, to] = [along(a, t), along(b, w)]
        const [da, db] = [heading(a, t), heading(b, w)]
        const [sa, sb] = [Math.min(t + 0.001, 1) - Math.max(t - 0.001, 0), Math.min(w + 0.001, 1) - Math.max(w - 0.001, 0)]
        const [fx, fy, gx, gy] = [da.x / sa, da.y / sa, db.x / sb, db.y / sb]
        const det = fx * gy - fy * gx
        if (Math.abs(det) < 1e-9) break
        t = Math.min(Math.max(t + ((to.x - at.x) * gy - (to.y - at.y) * gx) / det, 0), 1)
        w = Math.min(Math.max(w + ((to.x - at.x) * fy - (to.y - at.y) * fx) / det, 0), 1)
      }
      if (gap(along(a, t), along(b, w)) < TOUCH) found.push([t, w])
    }
  return found
}

/** Adds a point wherever an outline is crossed or touched by another. */
function divided(outlines: PenPoint[][]): PenPoint[][] {
  const lines = outlines.map((points) => points.map((_, i) => lineOf(points, i)))
  const cuts = lines.map((own) => own.map((): number[] => []))
  for (let a = 0; a < lines.length; a++)
    for (let b = a + 1; b < lines.length; b++)
      for (const [i, p] of lines[a].entries())
        for (const [j, q] of lines[b].entries()) {
          if (!meet(p, q)) continue
          for (const [t, u] of crossings(p, q)) cuts[a][i].push(t), cuts[b][j].push(u)
          // Where one begins on the other. That also finds the ends of an edge they share.
          for (const [from, on, list] of [[p.a, q, cuts[b][j]], [q.a, p, cuts[a][i]]] as const) {
            if (!holds(on, from)) continue
            const { t, distance } = closest(on, from)
            if (distance < TOUCH) list.push(t)
          }
        }
  return outlines.map((points, k) => {
    let out = points
    for (let i = points.length - 1; i >= 0; i--) {
      const own = lines[k][i]
      let end = 1
      let last: Pt = own.b
      for (const t of cuts[k][i].sort((x, y) => y - x)) {
        const at = along(own, t)
        if (gap(at, last) < SAME || gap(at, own.a) < SAME) continue
        // What is left of the edge ends where it was last cut.
        out = insertPoint(out, i, t / end)
        ;[end, last] = [t, at]
      }
    }
    return out
  })
}

function winds(polygon: Pt[], p: Pt): boolean {
  let turns = 0
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[j], polygon[i]]
    if (a.y > p.y !== b.y > p.y && a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x) > p.x) turns += b.y > a.y ? 1 : -1
  }
  return turns !== 0
}

interface Way {
  from: number
  to: number
  line: Edge
}

/** The edges that lie on the outside of all outlines together, and the points they go between. */
function outside(outlines: PenPoint[][]): { ways: Way[]; spots: Pt[] } {
  const spots: Pt[] = []
  const spotOf = (p: Pt): number => {
    const known = spots.findIndex((s) => gap(s, p) < SAME)
    return known < 0 ? spots.push({ x: p.x, y: p.y }) - 1 : known
  }
  const lines = outlines.map((points) => points.map((_, i) => lineOf(points, i)))
  const polygons = outlines.map(flatten)
  const ways: Way[] = []
  for (const [k, own] of lines.entries())
    for (const line of own) {
      const middle = along(line, 0.5)
      const isShown = lines.every((others, n) => {
        if (n === k) return true
        const beside = others.flatMap((other) => {
          if (!holds(other, middle)) return []
          const { t, distance } = closest(other, middle)
          return distance < TOUCH ? [{ other, t }] : []
        })
        if (!beside.length) return !winds(polygons[n], middle)
        // Along each other, one of the two is enough. With an outline on either side, neither is on the outside.
        const way = heading(line, 0.5)
        const isAlong = beside.some(({ other, t }) => {
          const theirs = heading(other, t)
          return theirs.x * way.x + theirs.y * way.y > 0
        })
        return isAlong && k < n
      })
      const [from, to] = [spotOf(line.a), spotOf(line.b)]
      if (isShown && (from !== to || !line.straight)) ways.push({ from, to, line })
    }
  // There and back again on the way to a hole.
  for (let i = ways.length - 1; i >= 0; i--) {
    const back = ways[i] && ways.findIndex((w) => w.from === ways[i].to && w.to === ways[i].from && w.line.straight && ways[i].line.straight)
    if (back === undefined || back < 0) continue
    for (const n of [Math.max(i, back), Math.min(i, back)]) ways.splice(n, 1)
  }
  return { ways, spots }
}

/** Closed outlines from edges, or null when one leads nowhere. */
function chained({ ways, spots }: { ways: Way[]; spots: Pt[] }): PenPoint[][] | null {
  const open = new Map<number, Way[]>()
  for (const w of ways) open.set(w.from, [...(open.get(w.from) ?? []), w])
  const take = (from: number, before: Way | null): Way | null => {
    const list = open.get(from) ?? []
    // Where pieces touch in a point, the sharpest turn to the right stays with the same piece.
    const turn = (w: Way): number => {
      const [a, b] = [heading(before!.line, 1), heading(w.line, 0)]
      return Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y)
    }
    const next = before && list.length > 1 ? list.reduce((a, b) => (turn(b) > turn(a) ? b : a)) : list[0]
    if (!next) return null
    open.set(from, list.filter((w) => w !== next))
    return next
  }
  const outlines: PenPoint[][] = []
  for (const { from: start } of ways)
    for (let first = take(start, null); first; first = take(start, null)) {
      const loop = [first]
      while (loop.at(-1)!.to !== start) {
        const last = loop.at(-1)!
        let next = take(last.to, last)
        if (!next) {
          const away = (n: number): number => gap(spots[n], spots[last.to])
          const near = [...open.keys()].filter((n) => (n === start || open.get(n)!.length) && away(n) < LEAP).sort((a, b) => away(a) - away(b))
          if (near[0] === start) break
          next = near.length ? take(near[0], last) : null
        }
        if (!next) return null
        loop.push(next)
      }
      outlines.push(loop.map(({ line }, i) => {
        const { a, b } = { a: line.a, b: loop.at(i - 1)!.line.b }
        const joined = { x: a.x, y: a.y, in: b.in, out: a.out, smooth: a.smooth && b.smooth && gap(a, b) < 1e-6 }
        return joined.in || joined.out ? joined : corner(a)
      }))
    }
  return outlines
}

/** Without the points that a straight line passes anyway. */
function plain(points: PenPoint[]): PenPoint[] {
  const out = [...points]
  for (let i = 0; i < out.length && out.length > 3; ) {
    const [a, p, b] = [out.at(i - 1)!, out[i], out[(i + 1) % out.length]]
    const straight = !a.out && !p.in && !p.out && !b.in && (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y) > 0
    if (straight && closest(lineOf([a, b], 0), p).distance < TOUCH) out.splice(i, 1), (i = Math.max(i - 1, 0))
    else i++
  }
  return out
}

/** An outline is one closed line, so a hole hangs on it by a line there and back, which has no width. */
function withHole(points: PenPoint[], hole: PenPoint[]): PenPoint[] {
  let best = { index: 0, t: 0, hole: 0, distance: Infinity }
  for (const [n, p] of hole.entries())
    for (const index of points.keys()) {
      const { t, distance } = closest(lineOf(points, index), p)
      if (distance < best.distance) best = { index, t, hole: n, distance }
    }
  const line = edge(points, best.index)
  const at = along(line, best.t)
  const [isStart, isEnd] = [gap(at, line.a) < SAME, gap(at, line.b) < SAME]
  const all = isStart || isEnd ? points : insertPoint(points, best.index, best.t)
  const from = isStart ? best.index : (best.index + 1) % all.length
  const around = [...hole.slice(best.hole), ...hole.slice(0, best.hole)]
  const leave = (p: PenPoint): PenPoint => ({ ...p, out: null, smooth: false })
  const enter = (p: PenPoint): PenPoint => ({ ...p, in: null, smooth: false })
  return [...all.slice(0, from), leave(all[from]), enter(around[0]), ...around.slice(1), leave(around[0]), enter(all[from]), ...all.slice(from + 1)]
}

/** Puts every hole into the outline it is in. */
function withHoles(outlines: PenPoint[][]): PenPoint[][] {
  const sized = outlines.map((points) => ({ points, area: signedArea(flatten(points)) })).filter(({ area }) => Math.abs(area) >= LEAST)
  const outer = sized.filter(({ area }) => area > 0).sort((a, b) => a.area - b.area)
  const inside = outer.map(({ points }) => flatten(points))
  for (const { points: hole } of sized.filter(({ area }) => area < 0)) {
    const around = inside.findIndex((polygon) => winds(polygon, hole[0]))
    if (around >= 0) outer[around].points = withHole(outer[around].points, hole)
  }
  return outer.map(({ points }) => points)
}

/**
 * One outline around all that these outlines cover together, for every piece that hangs together. Their curves stay
 * curves. The photo's size is for checking the result against what they cover now.
 */
export function unite(outlines: PenPoint[][], width: number, height: number): PenPoint[][] {
  if (outlines.length < 2) return outlines
  const filled = (list: PenPoint[][]): Uint8Array => fillShapes(list.map((points): Shape => ({ id: '', points })), width, height)
  const before = filled(outlines)
  const loops = chained(outside(divided(outlines.map(clockwise))))
  if (loops) {
    const all = withHoles(loops.map(plain))
    const after = filled(all)
    let [size, wrong] = [0, 0]
    for (let i = 0; i < before.length; i++) (size += before[i]), (wrong += before[i] === after[i] ? 0 : 1)
    // Tiny holes were filled on purpose.
    const specks = loops.filter((points) => Math.abs(signedArea(flatten(points))) < LEAST).length
    if (wrong <= 8 + size * 0.0002 + specks * LEAST * 2) return all
  }
  // Lines that cross themselves, for example. The edge of what is covered is always there to follow.
  const lines = trace(signedDistance({ ...emptyLayers(width, height), shapes: before }), 0)
  return lines.length ? withHoles(lines.map((line) => line.map(corner))) : outlines
}
