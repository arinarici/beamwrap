import { isGame, isPicture, runsOf, turnOf } from './content'
import type { Content, Fit, Place, Side, TextContent } from './content'
import type { Pt } from './geometry'

/** Where a picture or text sits in its mask. The mask runs from 0 to 1 on both axes; x and y are the centre. */
export interface Box {
  x: number
  y: number
  /** Width and height before turning. */
  w: number
  h: number
  /** Degrees clockwise. */
  turn: number
  /** The mask's width over its height: a turned box needs real proportions. */
  aspect: number
}

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 4
export const CENTRED: Place = { x: 0, y: 0, zoom: 1 }

const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max)

/** Cosine and sine. */
export const direction = (turn: number): [number, number] => [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]
const spread = (turn: number): number[] => direction(turn).map(Math.abs)

/** Width and height, in heights of the mask, of the smallest turned box that leaves no part of the mask empty. */
export function turnedRoom(turn: number, aspect: number): [number, number] {
  const [c, s] = spread(turn)
  return [aspect * c + s, aspect * s + c]
}

/**
 * Aspects are width over height. Fit shows all of an upright picture and keeps
 * its size when it is turned. Fill leaves no part of the mask empty at any angle.
 */
export function pictureBox(fit: Fit, place: Place | undefined, maskAspect: number, pictureAspect: number): Box {
  const { x, y, zoom, turn = 0 } = place ?? CENTRED
  const [width, height] = turnedRoom(turn, maskAspect)
  const size = fit === 'fit' ? Math.min(maskAspect / pictureAspect, 1) : Math.max(width / pictureAspect, height)
  const h = size * zoom
  return { x: 0.5 + x, y: 0.5 + y, w: (h * pictureAspect) / maskAspect, h, turn, aspect: maskAspect }
}

/** Until a game is moved or resized, it fills its mask at any angle. */
function filling(turn: number, aspect: number): Place {
  const [width, height] = turnedRoom(turn, aspect)
  return { ...CENTRED, zoom: height, stretch: width / aspect / height }
}

/** Where a game is played. Its zoom is its height, as a share of the mask's. */
export function gameBox(c: Content, aspect: number): Box {
  const { x, y, zoom, stretch = 1, turn = 0 } = placeOf(c, aspect) ?? CENTRED
  return { x: 0.5 + x, y: 0.5 + y, w: zoom * stretch, h: zoom, turn, aspect }
}

/** The room text has, in heights of the mask: as long as the mask is in the direction the text runs, and as high across it. */
export function textRoom(turn: number, aspect: number): [number, number] {
  const [c, s] = spread(turn)
  return [Math.min(aspect / c, 1 / s), Math.min(aspect / s, 1 / c)]
}

/** The share of its room that text may fill from end to end. */
export const TEXT_FILL = 0.94

/** Splits a step on the mask into how far it goes along the text and across it, in heights of the mask. */
function alongText(turn: number, aspect: number, by: Pt): [number, number] {
  const [c, s] = direction(turn)
  return [by.x * aspect * c + by.y * s, by.y * c - by.x * aspect * s]
}

function fromText(turn: number, aspect: number, along: number, across: number): Pt {
  const [c, s] = direction(turn)
  return { x: (along * c - across * s) / aspect, y: along * s + across * c }
}

/** Where a block of text sits that is `width` by `height`, in heights of the mask. */
export function textBox(text: TextContent, width: number, height: number, aspect: number): Box {
  const { x = 0, y = 0, turn = 0, side } = text
  const [moved, across] = alongText(turn, aspect, { x, y })
  const toSide = (textRoom(turn, aspect)[0] * TEXT_FILL - width) / 2
  const along = moved + (side === 'left' ? -toSide : side === 'right' ? toSide : 0)
  // Scrolling text runs through the whole mask, so it has no place in that direction.
  const runs = runsOf(text)
  const at = fromText(turn, aspect, runs === 'along' ? 0 : along, runs === 'across' ? 0 : across)
  return { x: 0.5 + at.x, y: 0.5 + at.y, w: width / aspect, h: height, turn, aspect }
}

/** Null for what always fills its mask. `aspect` is the mask's. */
export function placeOf(c: Content, aspect: number): Place | null {
  if (isGame(c)) return { ...(c.place ?? filling(c.turn ?? 0, aspect)), turn: c.turn }
  if (c.kind === 'text') return { x: c.x ?? 0, y: c.y ?? 0, zoom: 1, turn: c.turn }
  return isPicture(c) ? (c.place ?? CENTRED) : null
}

export function withPlace(c: Content, place: Place): Content {
  if (c.kind === 'text') return { ...c, x: place.x || undefined, y: place.y || undefined, turn: place.turn || undefined }
  if (isGame(c)) {
    const { turn, ...rest } = place
    return { ...c, turn: turn || undefined, place: rest }
  }
  return isPicture(c) ? { ...c, place } : c
}

/** What is left of a step on the mask for this content. */
export function allowedStep(c: Content, aspect: number, by: Pt): Pt {
  const runs = c.kind === 'text' && runsOf(c)
  if (!runs) return by
  const turn = turnOf(c)
  const [along, across] = alongText(turn, aspect, by)
  return runs === 'along' ? fromText(turn, aspect, 0, across) : fromText(turn, aspect, along, 0)
}

/** Sends text to a side of its mask, at the height it was moved to. */
export function withSide(c: TextContent, side: Side): TextContent {
  const runsUp = Math.abs(direction(c.turn ?? 0)[1]) > Math.SQRT1_2
  return { ...c, side: side === 'middle' ? undefined : side, [runsUp ? 'y' : 'x']: undefined }
}

export function inBox(b: Box, p: Pt): boolean {
  const [c, s] = direction(b.turn)
  const x = (p.x - b.x) * b.aspect
  const y = p.y - b.y
  return Math.abs(x * c + y * s) <= (b.w * b.aspect) / 2 && Math.abs(y * c - x * s) <= b.h / 2
}

/** A spot of the box, given in halves of its width and height from the centre. */
export function boxPoint(b: Box, i: number, j: number): Pt {
  const [c, s] = direction(b.turn)
  const x = (i * b.w * b.aspect) / 2
  const y = (j * b.h) / 2
  return { x: b.x + (x * c - y * s) / b.aspect, y: b.y + x * s + y * c }
}

/** Top-left, top-right, bottom-right, bottom-left, as seen before turning. */
export const boxCorners = (b: Box): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => boxPoint(b, i, j))

const SNAP = 0.015

/** Pulls the edges and centre of what is moved onto the edges and middle of the mask. */
function snapped(centre: number, size: number): number {
  let best = centre
  let distance = SNAP
  for (const target of [0, 0.5, 1])
    for (const part of [-size / 2, 0, size / 2]) {
      const off = Math.abs(centre + part - target)
      if (off < distance) [best, distance] = [target - part, off]
    }
  return best
}

export function movedPlace(start: Place, box: Box, by: Pt): Place {
  const [c, s] = spread(box.turn)
  const width = box.w * c + (box.h * s) / box.aspect
  const height = box.w * box.aspect * s + box.h * c
  // Rounded, so that what is put back in the middle is exactly there. Adding 0 turns -0 into 0.
  const tidy = (v: number): number => clamp(Math.round(v * 1e6) / 1e6, -3, 3) + 0
  return {
    ...start,
    x: tidy(start.x + snapped(box.x + by.x, width) - box.x),
    y: tidy(start.y + snapped(box.y + by.y, height) - box.y)
  }
}

/** Drags corner `i` to `to` while the opposite corner stays put. */
export function resizedPlace(start: Place, box: Box, i: number, to: Pt): Place {
  const corners = boxCorners(box)
  const fixed = corners[(i + 2) % 4]
  const dx = corners[i].x - fixed.x
  const dy = corners[i].y - fixed.y
  const along = ((to.x - fixed.x) * dx + (to.y - fixed.y) * dy) / (dx * dx + dy * dy)
  const zoom = clamp(start.zoom * along, MIN_ZOOM, MAX_ZOOM)
  const k = zoom / start.zoom / 2
  return { ...start, zoom, x: fixed.x + dx * k - 0.5, y: fixed.y + dy * k - 0.5 }
}

/** Like `resizedPlace`, but width and height change apart. An upright box settles on the edges of the mask. */
export function stretchedPlace(start: Place, box: Box, i: number, to: Pt): Place {
  const fixed = boxCorners(box)[(i + 2) % 4]
  const [right, down] = [i === 1 || i === 2 ? 1 : -1, i > 1 ? 1 : -1]
  const settled = (v: number): number => (box.turn ? undefined : [0, 1].find((edge) => Math.abs(v - edge) < SNAP)) ?? v
  const [c, s] = direction(box.turn)
  const x = (settled(to.x) - fixed.x) * box.aspect
  const y = settled(to.y) - fixed.y
  const w = clamp(((x * c + y * s) * right) / box.aspect, MIN_ZOOM, MAX_ZOOM)
  const h = clamp((y * c - x * s) * down, MIN_ZOOM, MAX_ZOOM)
  const centre = boxPoint({ ...box, ...fixed, w, h }, right, down)
  return { ...start, x: centre.x - 0.5, y: centre.y - 0.5, zoom: h, stretch: w / h }
}

/** The box's new angle after the pointer went from `from` to `to` around it. Settles on quarter turns. */
export function turnedBy(box: Box, from: Pt, to: Pt): number {
  const angle = (p: Pt): number => (Math.atan2(p.y - box.y, (p.x - box.x) * box.aspect) * 180) / Math.PI
  const turn = box.turn + angle(to) - angle(from)
  const quarter = Math.round(turn / 90) * 90
  const settled = (Math.abs(turn - quarter) < 3 ? quarter : Math.round(turn * 2) / 2) + 360
  return settled % 360 > 180 ? (settled % 360) - 360 : settled % 360
}

export function withTurn(c: Content, turn: number): Content {
  if (c.kind === 'color') return c
  return isPicture(c) ? { ...c, place: { ...(c.place ?? CENTRED), turn: turn || undefined } } : { ...c, turn: turn || undefined }
}

export const zoomedPlace = (start: Place, by: number): Place => ({
  ...start,
  zoom: clamp(start.zoom * by, MIN_ZOOM, MAX_ZOOM)
})

/** Places for `count` pictures next to each other, in reading order. */
export function sideBySide(count: number): Place[] {
  const columns = Math.ceil(Math.sqrt(count))
  const rows = Math.ceil(count / columns)
  return Array.from({ length: count }, (_, i) => ({
    x: ((i % columns) + 0.5) / columns - 0.5,
    y: (Math.floor(i / columns) + 0.5) / rows - 0.5,
    zoom: 0.96 / columns
  }))
}
