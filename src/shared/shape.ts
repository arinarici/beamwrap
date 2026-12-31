import type { Pt } from './geometry'
import type { Size } from './surface'

/**
 * One point of a drawn outline. Handles are offsets from the point and bend
 * the line on that side; without them the line is straight.
 */
export interface PenPoint extends Pt {
  in: Pt | null
  out: Pt | null
  /** Both handles stay in one line, so the outline has no kink here. */
  smooth: boolean
}

/** A closed outline that stays editable. */
export interface Shape {
  id: string
  points: PenPoint[]
}

export type Side = 'in' | 'out'

const plus = (a: Pt, b: Pt | null): Pt => (b ? { x: a.x + b.x, y: a.y + b.y } : { x: a.x, y: a.y })
const minus = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y })
const times = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k })
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const distance = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y)

export const corner = (p: Pt): PenPoint => ({ x: p.x, y: p.y, in: null, out: null, smooth: false })

export interface Box extends Pt, Size {}

/**
 * The box pulled open from `from` to `to`, inside a photo of size `room`.
 * `even` gives it equal sides, `centred` keeps `from` in its middle.
 */
export function pullBox(from: Pt, to: Pt, room: Size, even = false, centred = false): Box {
  const free = (start: number, by: number, size: number): number =>
    Math.max(0, centred ? Math.min(start, size - start) : by < 0 ? start : size - start)
  const by = minus(to, from)
  const most = { x: free(from.x, by.x, room.width), y: free(from.y, by.y, room.height) }
  const side = Math.max(Math.abs(by.x), Math.abs(by.y))
  const width = Math.min(even ? Math.min(side, most.y) : Math.abs(by.x), most.x)
  const height = Math.min(even ? Math.min(side, most.x) : Math.abs(by.y), most.y)
  return {
    x: centred || by.x < 0 ? from.x - width : from.x,
    y: centred || by.y < 0 ? from.y - height : from.y,
    width: centred ? width * 2 : width,
    height: centred ? height * 2 : height
  }
}

export function rectangle({ x, y, width, height }: Box): PenPoint[] {
  return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }].map(corner)
}

/** The circle that fills the box, or an oval if its sides differ. */
export function circle({ x, y, width, height }: Box): PenPoint[] {
  const rx = width / 2
  const ry = height / 2
  // Handles of this length come closest to a true circle.
  const k = 0.5523
  return [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }].map((p) => {
    const out = { x: -p.y * rx * k, y: p.x * ry * k }
    return { x: x + rx + p.x * rx, y: y + ry + p.y * ry, in: { x: -out.x, y: -out.y }, out, smooth: true }
  })
}

/** Whether closing the outline would give it any area. */
export function encloses(points: PenPoint[]): boolean {
  return points.length >= 3 || (points.length === 2 && points.some((p) => p.in || p.out))
}

export interface Edge {
  a: PenPoint
  b: PenPoint
  c1: Pt
  c2: Pt
  straight: boolean
}

/** The line from point `i` to the next. */
export function edge(points: PenPoint[], i: number): Edge {
  const a = points[i]
  const b = points[(i + 1) % points.length]
  return { a, b, c1: plus(a, a.out), c2: plus(b, b.in), straight: !a.out && !b.in }
}

/** Where one is after the share `t` of an edge. */
export function along({ a, b, c1, c2, straight }: Edge, t: number): Pt {
  if (straight) return mix(a, b, t)
  const p = mix(a, c1, t)
  const q = mix(c1, c2, t)
  const r = mix(c2, b, t)
  return mix(mix(p, q, t), mix(q, r, t), t)
}

/** The outline as short straight lines. */
export function flatten(points: PenPoint[]): Pt[] {
  return points.flatMap((_, i) => {
    const e = edge(points, i)
    if (e.straight) return [{ x: e.a.x, y: e.a.y }]
    const length = distance(e.a, e.c1) + distance(e.c1, e.c2) + distance(e.c2, e.b)
    const steps = Math.min(Math.max(Math.ceil(length / 5), 8), 128)
    return Array.from({ length: steps }, (_, k) => along(e, k / steps))
  })
}

/** SVG path data. */
export function toPath(points: PenPoint[], closed: boolean): string {
  if (!points.length) return ''
  const lines = points.slice(0, closed ? undefined : -1).map((_, i) => {
    const { b, c1, c2, straight } = edge(points, i)
    return straight ? `L${b.x} ${b.y}` : `C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`
  })
  return `M${points[0].x} ${points[0].y}${lines.join('')}${closed ? 'Z' : ''}`
}

/** Spans of row `y` inside the outline. Overlapping loops count as filled. */
function spans(polygon: Pt[], y: number): [number, number][] {
  const hits: { x: number; turn: number }[] = []
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j]
    const b = polygon[i]
    if (a.y > y !== b.y > y) hits.push({ x: a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x), turn: b.y > a.y ? 1 : -1 })
  }
  hits.sort((a, b) => a.x - b.x)
  const out: [number, number][] = []
  let winding = 0
  let from = 0
  for (const { x, turn } of hits) {
    if (!winding) from = x
    winding += turn
    if (!winding) out.push([from, x])
  }
  return out
}

/** Pixels covered by any of the shapes: 1 inside, 0 outside. */
export function fillShapes(shapes: Shape[], width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  for (const { points } of shapes) {
    const polygon = flatten(points)
    const ys = polygon.map((p) => p.y)
    const last = Math.min(height, Math.ceil(Math.max(...ys)))
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < last; y++)
      for (const [x0, x1] of spans(polygon, y + 0.5)) {
        const from = Math.max(0, Math.ceil(x0 - 0.5))
        const to = Math.min(width, Math.ceil(x1 - 0.5))
        if (to > from) out.fill(1, y * width + from, y * width + to)
      }
  }
  return out
}

// ---- Editing. Every function returns new points and leaves the input alone. ----

const replace = (points: PenPoint[], i: number, p: PenPoint): PenPoint[] => points.map((old, k) => (k === i ? p : old))

export function movePenPoint(points: PenPoint[], i: number, to: Pt): PenPoint[] {
  return replace(points, i, { ...points[i], x: to.x, y: to.y })
}

export function moveAll(points: PenPoint[], by: Pt): PenPoint[] {
  return points.map((p) => ({ ...p, x: p.x + by.x, y: p.y + by.y }))
}

/** The box around an outline. */
export function boundsOf(points: PenPoint[]): Box {
  const line = flatten(points)
  const xs = line.map((p) => p.x)
  const ys = line.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export const middleOf = (b: Box): Pt => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/**
 * The frame that resizes and turns a shape: `gap` around it, but inside it on
 * a side where the photo ends, so that its corners can always be reached.
 */
export function frameAround(box: Box, gap: number, room: Size): Box {
  const sides = (from: number, to: number, end: number): [number, number] => {
    const edge = gap / 2
    const a = from - gap >= edge ? from - gap : Math.max(from + gap, edge)
    const b = to + gap <= end - edge ? to + gap : Math.min(to - gap, end - edge)
    if (b - a >= gap * 2) return [a, b]
    const middle = Math.min(Math.max((a + b) / 2, edge + gap), end - edge - gap)
    return [middle - gap, middle + gap]
  }
  const [left, right] = sides(box.x, box.x + box.width, room.width)
  const [top, bottom] = sides(box.y, box.y + box.height, room.height)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function around(points: PenPoint[], centre: Pt, change: (p: Pt) => Pt): PenPoint[] {
  return points.map((p) => ({ ...p, ...plus(centre, change(minus(p, centre))), in: p.in && change(p.in), out: p.out && change(p.out) }))
}

/**
 * Drags corner `i` of the box around a shape, clockwise from the top left. Its
 * proportions stay, and so does the opposite corner, or the middle if `centred`.
 */
export function resizeAll(points: PenPoint[], i: number, by: Pt, smallest: number, centred = false): PenPoint[] {
  const box = boundsOf(points)
  const corners = rectangle(box)
  const fixed = centred ? middleOf(box) : corners[(i + 2) % 4]
  const reach = minus(corners[i], fixed)
  const to = plus(reach, by)
  const least = Math.min(smallest / Math.max(box.width, box.height), 1)
  const k = Math.max((to.x * reach.x + to.y * reach.y) / (reach.x ** 2 + reach.y ** 2), least)
  return around(points, fixed, (p) => times(p, k))
}

const turned = (p: Pt, degrees: number): Pt => {
  const c = Math.cos((degrees * Math.PI) / 180)
  const s = Math.sin((degrees * Math.PI) / 180)
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
}

/** Turns a shape around the middle of its box. */
export function turnAll(points: PenPoint[], degrees: number): PenPoint[] {
  return around(points, middleOf(boundsOf(points)), (p) => turned(p, degrees))
}

const angle = (from: Pt, to: Pt): number => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI

/** What is left of an angle without its quarter turns: -45 to 45. */
const offLevel = (degrees: number): number => degrees - Math.round(degrees / 90) * 90

/** How far a rectangle leans, in degrees. Any other shape counts as upright. */
function leanOf(points: PenPoint[]): number {
  const sides = points.map((_, i) => edge(points, i))
  if (sides.length !== 4 || !sides.every((e) => e.straight)) return 0
  const longest = sides.reduce((a, b) => (distance(b.a, b.b) > distance(a.a, a.b) ? b : a))
  const lean = offLevel(angle(longest.a, longest.b))
  // Corners that were moved by hand are never quite square.
  return sides.every((e) => Math.abs(offLevel(angle(e.a, e.b) - lean)) < 3) ? lean : 0
}

/**
 * Like `resizeAll`, but width and height change apart. A rectangle that leans is
 * stretched along its own sides, so that its corners stay square.
 */
export function stretchAll(points: PenPoint[], i: number, by: Pt, smallest: number, centred = false): PenPoint[] {
  const lean = leanOf(points)
  const middle = middleOf(boundsOf(points))
  const level = around(points, middle, (p) => turned(p, -lean))
  const box = boundsOf(level)
  const corners = rectangle(box)
  const fixed = centred ? middleOf(box) : corners[(i + 2) % 4]
  const reach = minus(corners[i], fixed)
  const to = plus(reach, turned(by, -lean))
  const k = (axis: 'x' | 'y', size: number): number =>
    size > 0 ? Math.max(to[axis] / reach[axis], Math.min(smallest / size, 1)) : 1
  const [kx, ky] = [k('x', box.width), k('y', box.height)]
  return around(around(level, fixed, (p) => ({ x: p.x * kx, y: p.y * ky })), middle, (p) => turned(p, lean))
}

/**
 * How far a pointer that went from `from` to `to` turns a shape, in degrees.
 * It settles on quarter turns, and where the shape's first straight side is level or upright.
 */
export function turnBetween(points: PenPoint[], from: Pt, to: Pt): number {
  const middle = middleOf(boundsOf(points))
  const turn = angle(middle, to) - angle(middle, from)
  const side = points.map((_, i) => edge(points, i)).find((e) => e.straight)
  for (const start of [0, side ? angle(side.a, side.b) : 0]) {
    const quarter = Math.round((start + turn) / 90) * 90
    if (Math.abs(start + turn - quarter) < 2.5) return quarter - start
  }
  return turn
}

/** On a smooth point the opposite handle turns along and keeps its length. */
export function moveHandle(points: PenPoint[], i: number, side: Side, offset: Pt, breakApart = false): PenPoint[] {
  const p = points[i]
  const other: Side = side === 'in' ? 'out' : 'in'
  const next: PenPoint = { ...p, [side]: offset, smooth: p.smooth && !breakApart }
  const opposite = p[other]
  const length = Math.hypot(offset.x, offset.y)
  if (next.smooth && opposite && length > 0) next[other] = times(offset, -Math.hypot(opposite.x, opposite.y) / length)
  return replace(points, i, next)
}

/** Pulls the edge after point `i` so that its spot `t` lands on `to`. */
export function bendEdge(points: PenPoint[], i: number, t: number, to: Pt): PenPoint[] {
  const e = edge(points, i)
  const u = Math.min(Math.max(t, 0.1), 0.9)
  const out = e.straight ? times(minus(e.b, e.a), 1 / 3) : (e.a.out ?? { x: 0, y: 0 })
  const back = e.straight ? times(minus(e.a, e.b), 1 / 3) : (e.b.in ?? { x: 0, y: 0 })
  const by = minus(to, along(e, u))
  // The nearer end gives way more, the way dragging a wire feels.
  const weight = u * u * (3 - 2 * u)
  const j = (i + 1) % points.length
  const bent = moveHandle(points, i, 'out', plus(out, times(by, (1 - weight) / (3 * u * (1 - u) ** 2))))
  return moveHandle(bent, j, 'in', plus(back, times(by, weight / (3 * u * u * (1 - u)))))
}

/** Adds a point on the edge after point `i` without changing the outline. */
export function insertPoint(points: PenPoint[], i: number, t: number): PenPoint[] {
  const e = edge(points, i)
  const j = (i + 1) % points.length
  if (e.straight) return points.toSpliced(i + 1, 0, corner(mix(e.a, e.b, t)))
  const p = mix(e.a, e.c1, t)
  const q = mix(e.c1, e.c2, t)
  const r = mix(e.c2, e.b, t)
  const left = mix(p, q, t)
  const right = mix(q, r, t)
  const at = mix(left, right, t)
  const added: PenPoint = { ...at, in: minus(left, at), out: minus(right, at), smooth: true }
  const shorter = points.map((old, k) => ({
    ...old,
    out: k === i && old.out ? minus(p, e.a) : old.out,
    in: k === j && old.in ? minus(r, e.b) : old.in
  }))
  return shorter.toSpliced(i + 1, 0, added)
}

export function setCurved(points: PenPoint[], i: number, curved: boolean): PenPoint[] {
  const p = points[i]
  if (!curved) return replace(points, i, corner(p))
  const before = points.at(i - 1)!
  const after = points[(i + 1) % points.length]
  const span = distance(before, after) || 1
  const direction = times(minus(after, before), 1 / span)
  return replace(points, i, {
    ...p,
    in: times(direction, -distance(p, before) / 3),
    out: times(direction, distance(p, after) / 3),
    smooth: true
  })
}

export type Hit =
  | { kind: 'handle'; shapeId: string; index: number; side: Side }
  | { kind: 'point'; shapeId: string; index: number }
  | { kind: 'edge'; shapeId: string; index: number; t: number }
  | { kind: 'inside'; shapeId: string }

/**
 * What the pointer at `p` would grab. Small targets win over large ones.
 * Handles count only for the picked point, the only one that shows them.
 */
export function hitTest(shapes: Shape[], picked: { shapeId: string; index: number | null } | null, p: Pt, reach: number): Hit | null {
  const owner = shapes.find((s) => s.id === picked?.shapeId)
  if (owner && picked && picked.index !== null) {
    const { index } = picked
    const point = owner.points[index]
    for (const side of ['out', 'in'] as const)
      if (point?.[side] && distance(plus(point, point[side]), p) <= reach)
        return { kind: 'handle', shapeId: owner.id, index, side }
  }
  let best = reach
  let hit: Hit | null = null
  for (const s of shapes)
    s.points.forEach((point, index) => {
      const d = distance(point, p)
      if (d <= best) [best, hit] = [d, { kind: 'point', shapeId: s.id, index }]
    })
  if (hit) return hit
  best = reach * 0.7
  for (const s of shapes)
    s.points.forEach((_, index) => {
      const near = nearest(edge(s.points, index), p)
      if (near.distance <= best) [best, hit] = [near.distance, { kind: 'edge', shapeId: s.id, index, t: near.t }]
    })
  if (hit) return hit
  const inside = shapes.findLast((s) => spans(flatten(s.points), p.y).some(([a, b]) => a <= p.x && p.x <= b))
  return inside ? { kind: 'inside', shapeId: inside.id } : null
}

export function nearest(e: Edge, p: Pt): { t: number; distance: number } {
  const STEPS = 60
  const at = (t: number): number => distance(along(e, t), p)
  let t = 0
  for (let k = 1; k <= STEPS; k++) if (at(k / STEPS) < at(t)) t = k / STEPS
  for (let step = 0.5 / STEPS; step > 1e-5; step /= 2)
    for (const other of [t - step, t + step]) if (other >= 0 && other <= 1 && at(other) < at(t)) t = other
  return { t, distance: at(t) }
}
