import type { Pt } from './geometry'
import { corner, encloses, flatten, toPath } from './shape'
import type { PenPoint } from './shape'
import type { Size } from './surface'
import { signedArea } from './trace'

/**
 * Reads outlines from an SVG that a person or an AI drew over the photo, and writes masks as one.
 * Forgiving on purpose: AIs wrap their answer in other text and forget to
 * escape an ampersand, so this does not insist on valid XML.
 */

export interface SvgOutline {
  /** Null when the SVG has nothing better than "path12". */
  name: string | null
  /** The same object for all outlines of a group. */
  group: { name: string | null } | null
  /** Closed outlines that add up, in photo pixels. */
  points: PenPoint[][]
  /** Outlines cut out of them. */
  holes: PenPoint[][]
}

export interface SvgDrawing {
  outlines: SvgOutline[]
  /** Whether the drawing has the photo's proportions. If not, it was stretched, and may not match. */
  fits: boolean
}

type Attributes = Record<string, string>

/** Column by column: x' = a x + c y + e, y' = b x + d y + f. */
type Matrix = [number, number, number, number, number, number]

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

function times(m: Matrix, n: Matrix): Matrix {
  const [a, b, c, d, e, f] = m
  return [
    a * n[0] + c * n[1], b * n[0] + d * n[1],
    a * n[2] + c * n[3], b * n[2] + d * n[3],
    a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f
  ]
}

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi
const numbers = (text = ''): number[] => (text.match(NUMBER) ?? []).map(Number)

function readTransform(text = ''): Matrix {
  let m = IDENTITY
  for (const [, name, list] of text.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const [a = 0, b, c, d = 0, e = 0, f = 0] = numbers(list)
    const angle = (a * Math.PI) / 180
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    if (name === 'matrix') m = times(m, [a, b ?? 0, c ?? 0, d, e, f])
    else if (name === 'translate') m = times(m, [1, 0, 0, 1, a, b ?? 0])
    else if (name === 'scale') m = times(m, [a, 0, 0, b ?? a, 0, 0])
    else if (name === 'skewX') m = times(m, [1, 0, Math.tan(angle), 1, 0, 0])
    else if (name === 'skewY') m = times(m, [1, Math.tan(angle), 0, 1, 0, 0])
    else if (name === 'rotate') {
      const [x, y] = [b ?? 0, c ?? 0]
      m = times(m, [cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y])
    }
  }
  return m
}

// ---- Shapes ----

const offset = (from: Pt, to: Pt): Pt | null => (from.x === to.x && from.y === to.y ? null : { x: to.x - from.x, y: to.y - from.y })

/** Adds to an outline the way a pen does. */
class Pen {
  points: PenPoint[] = []

  line(p: Pt): void {
    this.points.push(corner(p))
  }

  curve(c1: Pt, c2: Pt, p: Pt): void {
    const last = this.points.at(-1)!
    last.out = offset(last, c1)
    this.points.push({ ...corner(p), in: offset(p, c2) })
  }

  /** An elliptical arc, as a curve for every quarter or less. */
  arc(rx: number, ry: number, tilt: number, large: boolean, sweep: boolean, to: Pt): void {
    const from = this.points.at(-1)!
    const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)]
    const [dx, dy] = [(from.x - to.x) / 2, (from.y - to.y) / 2]
    const [x, y] = [cos * dx + sin * dy, cos * dy - sin * dx]
    if (!rx || !ry || (!dx && !dy)) return this.line(to)
    // Radii that are too small to reach are scaled up until they do.
    const reach = Math.max(Math.hypot(x / rx, y / ry), 1)
    const [a, b] = [Math.abs(rx) * reach, Math.abs(ry) * reach]
    const left = Math.max((a * a * b * b) / (a * a * y * y + b * b * x * x) - 1, 0)
    const k = Math.sqrt(left) * (large === sweep ? -1 : 1)
    const [cx, cy] = [(k * a * y) / b, (-k * b * x) / a]
    const start = Math.atan2((y - cy) / b, (x - cx) / a)
    let turn = Math.atan2((-y - cy) / b, (-x - cx) / a) - start
    if (sweep && turn < 0) turn += 2 * Math.PI
    if (!sweep && turn > 0) turn -= 2 * Math.PI
    const at = (u: number, v: number): Pt => ({
      x: cos * (cx + a * u) - sin * (cy + b * v) + (from.x + to.x) / 2,
      y: sin * (cx + a * u) + cos * (cy + b * v) + (from.y + to.y) / 2
    })
    const steps = Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6)
    const step = turn / steps
    const pull = (4 / 3) * Math.tan(step / 4)
    for (let i = 0; i < steps; i++) {
      const [s, e] = [start + i * step, start + (i + 1) * step]
      this.curve(
        at(Math.cos(s) - pull * Math.sin(s), Math.sin(s) + pull * Math.cos(s)),
        at(Math.cos(e) + pull * Math.sin(e), Math.sin(e) - pull * Math.cos(e)),
        i === steps - 1 ? to : at(Math.cos(e), Math.sin(e))
      )
    }
  }
}

/** How many numbers each path command takes. */
const TAKES: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }

/** The numbers of an arc, where the two flags may be glued to what follows them. */
function arcNumbers(text: string): number[] {
  const out: number[] = []
  const pattern = new RegExp(NUMBER.source, 'iy')
  for (let i = 0; i < text.length; ) {
    if (/[\s,]/.test(text[i])) {
      i++
      continue
    }
    const flag = out.length % 7 === 3 || out.length % 7 === 4
    pattern.lastIndex = i
    const found = flag ? text[i] : pattern.exec(text)?.[0]
    if (!found) break
    out.push(Number(found))
    i += found.length
  }
  return out
}

/** The control point that a smooth curve mirrors. */
interface Mirror {
  of: 'C' | 'Q'
  p: Pt
}

function readPath(d = ''): PenPoint[][] {
  const pens: Pen[] = []
  let at: Pt = { x: 0, y: 0 }
  let start = at
  let mirror: Mirror | null = null
  let open = false
  const pen = (): Pen => {
    if (!open) {
      pens.push(new Pen())
      pens.at(-1)!.line(at)
      open = true
    }
    return pens.at(-1)!
  }
  for (const [, letter, rest] of d.matchAll(/([mlhvcsqtaz])([^mlhvcsqtaz]*)/gi)) {
    const command = letter.toUpperCase()
    const relative = letter !== command
    if (command === 'Z') {
      open = false
      at = start
      mirror = null
      continue
    }
    const all = command === 'A' ? arcNumbers(rest) : numbers(rest)
    const takes = TAKES[command]
    for (let i = 0; i + takes <= all.length; i += takes) {
      const n = all.slice(i, i + takes)
      const from = at
      const point = (k: number): Pt => (relative ? { x: from.x + n[k], y: from.y + n[k + 1] } : { x: n[k], y: n[k + 1] })
      const mirrored = (of: Mirror['of']): Pt =>
        mirror?.of === of ? { x: 2 * from.x - mirror.p.x, y: 2 * from.y - mirror.p.y } : from
      let next: Mirror | null = null
      if (command === 'M' && i === 0) {
        at = start = point(0)
        open = false
      } else if (command === 'M' || command === 'L') {
        pen().line((at = point(0)))
      } else if (command === 'H') pen().line((at = { x: relative ? from.x + n[0] : n[0], y: from.y }))
      else if (command === 'V') pen().line((at = { x: from.x, y: relative ? from.y + n[0] : n[0] }))
      else if (command === 'C' || command === 'S') {
        const c1 = command === 'C' ? point(0) : mirrored('C')
        const c2 = point(takes - 4)
        const p = pen()
        p.curve(c1, c2, (at = point(takes - 2)))
        next = { of: 'C', p: c2 }
      } else if (command === 'Q' || command === 'T') {
        const q = command === 'Q' ? point(0) : mirrored('Q')
        const to = point(takes - 2)
        const third = (a: Pt): Pt => ({ x: a.x + ((q.x - a.x) * 2) / 3, y: a.y + ((q.y - a.y) * 2) / 3 })
        pen().curve(third(from), third(to), (at = to))
        next = { of: 'Q', p: q }
      } else {
        const p = pen()
        p.arc(n[0], n[1], n[2], n[3] === 1, n[4] === 1, (at = point(5)))
      }
      mirror = next
    }
  }
  return pens.map((p) => p.points)
}

function ellipse(cx: number, cy: number, rx: number, ry: number): PenPoint[] {
  const pen = new Pen()
  pen.line({ x: cx, y: cy - ry })
  for (const [x, y] of [[rx, 0], [0, ry], [-rx, 0], [0, -ry]]) pen.arc(rx, ry, 0, false, true, { x: cx + x, y: cy + y })
  return pen.points
}

function rectangle(x: number, y: number, w: number, h: number, round: number[]): PenPoint[] {
  const pen = new Pen()
  const rx = Math.min(round[0] ?? round[1] ?? 0, w / 2)
  const ry = Math.min(round[1] ?? round[0] ?? 0, h / 2)
  const corners = [[x, y, 1, 0], [x + w, y, 0, 1], [x + w, y + h, -1, 0], [x, y + h, 0, -1]]
  for (const [cx, cy, dx, dy] of corners) {
    if (!rx || !ry) {
      pen.line({ x: cx, y: cy })
      continue
    }
    // From the end of the side before this corner to the start of the one after it.
    pen.line({ x: cx - dy * rx, y: cy + dx * ry })
    pen.arc(rx, ry, 0, false, true, { x: cx + dx * rx, y: cy + dy * ry })
  }
  return pen.points
}

/** The outlines an element draws, before any transform. Null for what draws none. */
function draw(tag: string, a: Attributes): PenPoint[][] | null {
  const n = (key: string): number => numbers(a[key])[0] ?? 0
  if (tag === 'path') return readPath(a.d)
  if (tag === 'polygon' || tag === 'polyline') {
    const list = numbers(a.points)
    return [Array.from({ length: Math.floor(list.length / 2) }, (_, i) => corner({ x: list[i * 2], y: list[i * 2 + 1] }))]
  }
  if (tag === 'rect') return [rectangle(n('x'), n('y'), n('width'), n('height'), [numbers(a.rx)[0], numbers(a.ry)[0]])]
  if (tag === 'circle') return [ellipse(n('cx'), n('cy'), n('r'), n('r'))]
  if (tag === 'ellipse') return [ellipse(n('cx'), n('cy'), n('rx'), n('ry'))]
  return null
}

/** Moves an outline to where it belongs and tidies it. */
function place(points: PenPoint[], [a, b, c, d, e, f]: Matrix): PenPoint[] {
  const turned = (p: Pt | null): Pt | null => p && { x: a * p.x + c * p.y, y: b * p.x + d * p.y }
  const out: PenPoint[] = []
  for (const p of points) {
    const next: PenPoint = { x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f, in: turned(p.in), out: turned(p.out), smooth: false }
    const last = out.at(-1)
    if (last && isSame(last, next) && !last.out && !next.in) last.out = next.out
    else out.push(next)
  }
  // Closing a path often repeats its first point.
  if (out.length > 1 && isSame(out[0], out.at(-1)!)) out[0].in ??= out.pop()!.in
  for (const p of out) p.smooth = !!p.in && !!p.out && isStraight(p.in, p.out)
  return out
}

const isSame = (a: Pt, b: Pt): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 0.01

/** Whether two handles lie on one line, on either side of their point. */
function isStraight(a: Pt, b: Pt): boolean {
  const size = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)
  return a.x * b.x + a.y * b.y < 0 && Math.abs(a.x * b.y - a.y * b.x) < size * 0.02
}

function contains(line: Pt[], p: Pt): boolean {
  let inside = false
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [a, b] = [line[i], line[j]]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Tells the outlines of a path that fill from those that cut a hole into it. */
function sortHoles(points: PenPoint[][], evenOdd: boolean): Pick<SvgOutline, 'points' | 'holes'> {
  const lines = points.map(flatten)
  const direction = lines.map((l) => Math.sign(signedArea(l)))
  const isHole = (i: number): boolean => {
    const around = lines.flatMap((l, k) => (k !== i && contains(l, lines[i][0]) ? [direction[k]] : []))
    return evenOdd ? around.length % 2 === 1 : around.length > 0 && around.reduce((sum, v) => sum + v, direction[i]) === 0
  }
  const holes = points.map((_, i) => isHole(i))
  return { points: points.filter((_, i) => !holes[i]), holes: points.filter((_, i) => holes[i]) }
}

// ---- The file ----

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decode(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, n: string) => ENTITIES[n])
}

function readAttributes(text: string): Attributes {
  const out: Attributes = {}
  for (const [, name, , double, single] of text.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g))
    out[name] = decode(double ?? single ?? '')
  // Presentation attributes may be written as style too.
  for (const [, name, value] of (out.style ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) out[name] ??= value.trim()
  return out
}

/** Names that programs make up, which say nothing. */
const MADE_UP = /^(path|polygon|polyline|rect|rectangle|circle|ellipse|shape|object|mask|outline|g|group|layer|svg|vector)?[\s_-]*[\d_-]*$/i

function nameOf(a: Attributes, title: string | undefined): string | null {
  for (const raw of [title, a['inkscape:label'], a['data-name'], a['aria-label'], a.id]) {
    if (!raw) continue
    // Illustrator writes a space as _x20_. Ids cannot hold spaces, so others use dashes.
    const name = raw.replace(/_x([0-9a-f]{2})_/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)))
    const words = (/\s/.test(name) ? name : name.replace(/[_-]+/g, ' ')).trim().replace(/\s+/g, ' ')
    if (words && !MADE_UP.test(words)) return (words[0].toUpperCase() + words.slice(1)).slice(0, 40)
  }
  return null
}

/** What these hold is not drawn where it stands. */
const APART = new Set(['defs', 'clippath', 'mask', 'pattern', 'symbol', 'marker', 'filter', 'text', 'foreignobject', 'metadata'])

interface Node {
  tag: string
  attributes: Attributes
  parent: Node | null
  matrix: Matrix
  hidden: boolean
  title?: string
  /** Outlines inside it, for groups. */
  count: number
}

export function readSvg(source: string, photo: Size): SvgDrawing {
  const begin = source.search(/<(\w+:)?svg[\s>]/i)
  if (begin < 0) return { outlines: [], fits: true }
  const text = source
    .slice(begin)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, '')
  const drawn: { node: Node; group: Node | null; points: PenPoint[][] }[] = []
  let fits = true
  /** The elements that are open, from the outside in. */
  const open: Node[] = []
  let titleFrom = -1
  for (const tag of text.matchAll(/<(\/?)(?:\w+:)?([\w.-]+)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g)) {
    const [whole, closing, rawName, rest, alone] = tag
    const name = rawName.toLowerCase()
    if (closing) {
      const last = open.at(-1)
      if (name === 'title' && titleFrom >= 0 && last) last.title = decode(text.slice(titleFrom, tag.index)).trim()
      if (name === 'title') titleFrom = -1
      const at = open.findLastIndex((n) => n.tag === name)
      if (at >= 0) open.length = at
      if (name === 'svg' && !open.length) break
      continue
    }
    if (name === 'title') {
      titleFrom = alone ? -1 : tag.index + whole.length
      continue
    }
    const a = readAttributes(rest)
    const parent = open.at(-1) ?? null
    const node: Node = {
      tag: name, attributes: a, parent, count: 0,
      matrix: times(parent?.matrix ?? IDENTITY, readTransform(a.transform)),
      hidden: !!parent?.hidden || APART.has(name) || a.display === 'none' || a.visibility === 'hidden'
    }
    if (name === 'svg' && !parent) {
      const [w, h] = [a.width, a.height].map((v) => (v && !v.includes('%') ? numbers(v)[0] : 0))
      const [x, y, width, height] = numbers(a.viewBox).length === 4 ? numbers(a.viewBox) : [0, 0, w || photo.width, h || photo.height]
      node.matrix = [photo.width / width, 0, 0, photo.height / height, (-x * photo.width) / width, (-y * photo.height) / height]
      fits = Math.abs((width / height / photo.width) * photo.height - 1) < 0.03
    }
    if (!alone) open.push(node)
    const points = node.hidden ? null : draw(name, a)
    const closed = points?.map((p) => place(p, node.matrix)).filter((p) => encloses(p) && Math.abs(signedArea(flatten(p))) >= 4)
    if (!closed?.length || !closed.flat().every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) continue
    drawn.push({ node, group: null, points: closed })
    for (let up: Node | null = parent; up; up = up.parent) up.count++
  }

  // A shape over the whole picture is its background, unless there is nothing else.
  const covers = (points: PenPoint[][]): boolean =>
    points.some((p) => Math.abs(signedArea(flatten(p))) > photo.width * photo.height * 0.98)
  const some = drawn.filter((d) => !covers(d.points))
  const kept = some.length ? some : drawn

  for (const d of kept) {
    let up = d.node.parent
    while (up && (up.tag !== 'g' || up.count < 2)) up = up.parent
    d.group = up
  }
  const groups = new Map<Node, { name: string | null }>()
  for (const { group } of kept)
    if (group && !groups.has(group) && kept.filter((d) => d.group === group).length > 1)
      groups.set(group, { name: nameOf(group.attributes, group.title) })
  return {
    fits,
    outlines: kept.map(({ node, group, points }) => ({
      name: nameOf(node.attributes, node.title),
      group: (group && groups.get(group)) ?? null,
      ...sortHoles(points, (node.attributes['fill-rule'] ?? node.parent?.attributes['fill-rule']) === 'evenodd')
    }))
  }
}

// ---- Writing ----

export interface SvgMask {
  name: string
  color: string
  group: { name: string } | null
  /** Closed outlines. Those that run counterclockwise inside another one are holes. */
  outlines: PenPoint[][]
}

const encode = (text: string): string => text.replace(/[&<>"]/g, (c) => `&${Object.keys(ENTITIES).find((k) => ENTITIES[k] === c)};`)

/** The same outline, drawn clockwise. */
export function clockwise(points: PenPoint[]): PenPoint[] {
  return signedArea(flatten(points)) < 0 ? points.toReversed().map((p) => ({ ...p, in: p.out, out: p.in })) : points
}

/**
 * Masks as a drawing the size of the photo's file, so that it lies exactly over it in other programs.
 * The outlines are in the pixels of `photo`, which may be a smaller copy. The first mask is at the back.
 */
export function writeSvg(masks: SvgMask[], photo: Size, file: Size): string {
  const [kx, ky] = [file.width / photo.width, file.height / photo.height]
  const round = (v: number): number => Math.round(v * 100) / 100
  const scaled = (p: Pt | null): Pt | null => p && { x: p.x * kx, y: p.y * ky }
  const path = (points: PenPoint[]): string =>
    toPath(points.map((p) => ({ ...p, ...scaled(p)!, in: scaled(p.in), out: scaled(p.out) })), true).replace(/-?\d+\.\d+(e-\d+)?/g, (v) => String(round(Number(v))))
  const used = new Set<string>()
  /** Drawing programs show the id as the layer's name. It has to be one word, and the only one of its kind. */
  const id = (name: string): string => {
    const word = name.trim().replace(/[^\p{L}\p{N}.-]+/gu, '_').replace(/^(?!\p{L})/u, '_')
    let free = word
    for (let n = 2; used.has(free); n++) free = `${word}_${n}`
    used.add(free)
    return free
  }
  const lines = masks.flatMap(({ name, color, group, outlines }, i) => {
    const space = group ? '    ' : '  '
    return [
      ...(group && group !== masks[i - 1]?.group ? [`  <g id="${id(group.name)}">`, `    <title>${encode(group.name)}</title>`] : []),
      `${space}<path id="${id(name)}" fill="${color}" fill-opacity="0.6" d="${outlines.map(path).join('')}"><title>${encode(name)}</title></path>`,
      ...(group && group !== masks[i + 1]?.group ? ['  </g>'] : [])
    ]
  })
  const { width, height } = file
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`, ...lines, '</svg>', ''
  ].join('\n')
}
