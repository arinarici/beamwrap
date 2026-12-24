import { isPicture } from './content'
import type { Content, Fit, Place } from './content'
import type { Pt } from './geometry'

/** Where a picture sits in its mask. The mask runs from 0 to 1 on both axes; x and y are the centre. */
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

/** The room text has: as long as the mask is in the direction the text runs. */
export function textBox(turn: number, aspect: number): Box {
  const [c, s] = spread(turn)
  return { x: 0.5, y: 0.5, w: Math.min(aspect / c, 1 / s) / aspect, h: Math.min(aspect / s, 1 / c), turn, aspect }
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

/** Pulls the picture's edges and centre onto the edges and middle of the mask. */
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
  return {
    ...start,
    x: clamp(snapped(box.x + by.x, width) - 0.5, -3, 3),
    y: clamp(snapped(box.y + by.y, height) - 0.5, -3, 3)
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
