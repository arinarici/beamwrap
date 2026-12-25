import type { Pt } from './geometry'
import type { DistanceField } from './mask'

/** How far, in photo pixels, a traced line may be from the edge, so that it does not need a point for every pixel. */
const SLACK = 0.75

/** Positive when drawn clockwise on screen. */
export function signedArea(line: Pt[]): number {
  return line.reduce((sum, p, i) => sum + p.x * line[(i + 1) % line.length].y - line[(i + 1) % line.length].x * p.y, 0) / 2
}

/**
 * The edge of a mask that was grown by `level` pixels, as closed lines in
 * photo pixels. Outer edges run clockwise on screen, holes the other way.
 */
export function trace(field: DistanceField, level: number): Pt[][] {
  // One pixel more on every side, where nothing is filled, so that every line closes.
  const w = field.width + 2
  const h = field.height + 2
  const data = new Float32Array(w * h).fill(level + 1)
  for (let y = 0; y < field.height; y++) data.set(field.data.subarray(y * field.width, (y + 1) * field.width), (y + 1) * w + 1)
  // Mirrored around the level, so that a mask at the photo's border ends exactly there.
  const beyond = (outer: number, inner: number): void => {
    data[outer] = Math.max(2 * level - data[inner], data[inner])
  }
  for (let y = 1; y < h - 1; y++) beyond(y * w, y * w + 1), beyond(y * w + w - 1, y * w + w - 2)
  for (let x = 1; x < w - 1; x++) beyond(x, w + x), beyond((h - 1) * w + x, (h - 2) * w + x)

  // Pixels are joined to their right and lower neighbors. The edge crosses some of these joints: even numbers
  // are to the right, odd ones down. Every square of four pixels leads from one crossing to the next.
  const next = new Map<number, number>()
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x
      const a = data[i] < level
      const b = data[i + 1] < level
      const c = data[i + w + 1] < level
      const d = data[i + w] < level
      if (a === b && b === c && c === d) continue
      const top = 2 * i
      const left = 2 * i + 1
      const right = 2 * (i + 1) + 1
      const bottom = 2 * (i + w)
      if (a === c && b === d) {
        // Two corners touch. The middle says whether they are one piece.
        const joined = data[i] + data[i + 1] + data[i + w] + data[i + w + 1] < 4 * level
        if (a) next.set(top, joined ? right : left), next.set(bottom, joined ? left : right)
        else next.set(right, joined ? bottom : top), next.set(left, joined ? top : bottom)
        continue
      }
      // With the inside on the right-hand side, the line enters where a filled corner is followed by an empty one, clockwise.
      const from = a && !b ? top : b && !c ? right : c && !d ? bottom : left
      const to = !a && b ? top : !b && c ? right : !c && d ? bottom : left
      next.set(from, to)
    }

  const at = (crossing: number): Pt => {
    const i = crossing >> 1
    const down = crossing % 2
    const j = i + (down ? w : 1)
    const t = (level - data[i]) / (data[j] - data[i])
    // Values belong to the middle of their pixel.
    return { x: field.x + (i % w) - 0.5 + (down ? 0 : t), y: field.y + Math.floor(i / w) - 0.5 + (down ? t : 0) }
  }
  const lines: Pt[][] = []
  while (next.size) {
    const [start] = next.keys()
    const line: Pt[] = []
    for (let k: number | undefined = start; k !== undefined; ) {
      line.push(at(k))
      const to: number | undefined = next.get(k)
      next.delete(k)
      k = to !== undefined && next.has(to) ? to : undefined
    }
    const simple = simplify(line)
    if (simple.length > 2 && Math.abs(signedArea(simple)) >= 4) lines.push(simple)
  }
  return lines
}

/** Leaves out points of a closed line that hardly change it (Ramer, Douglas and Peucker). */
function simplify(line: Pt[]): Pt[] {
  const far = (from: Pt): number => line.reduce((best, p, i) => (away(p, from) > away(line[best], from) ? i : best), 0)
  // Two points as far apart as can be are surely corners.
  const first = far(line[0])
  const turned = [...line.slice(first), ...line.slice(0, first)]
  const second = turned.reduce((best, p, i) => (away(p, turned[0]) > away(turned[best], turned[0]) ? i : best), 0)
  const keep = new Set([0, second])
  const parts = [[0, second], [second, turned.length]]
  while (parts.length) {
    const [from, to] = parts.pop()!
    const [a, b] = [turned[from], turned[to % turned.length]]
    let most = SLACK
    let corner = -1
    for (let i = from + 1; i < to; i++) {
      const d = offLine(turned[i], a, b)
      if (d > most) [most, corner] = [d, i]
    }
    if (corner < 0) continue
    keep.add(corner)
    parts.push([from, corner], [corner, to])
  }
  return turned.filter((_, i) => keep.has(i))
}

const away = (p: Pt, q: Pt): number => Math.hypot(p.x - q.x, p.y - q.y)

/** Distance from the line between two points. */
function offLine(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const long = dx * dx + dy * dy
  const t = long ? Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / long, 0), 1) : 0
  return away(p, { x: a.x + t * dx, y: a.y + t * dy })
}
