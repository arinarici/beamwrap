import type { Fit, Place } from './content'
import type { Pt } from './geometry'

/** Where a picture sits in its mask. The mask runs from 0 to 1 on both axes; x and y are the centre. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 4
export const CENTRED: Place = { x: 0, y: 0, zoom: 1 }

const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max)

/** Aspects are width over height. */
export function pictureBox(fit: Fit, place: Place | undefined, maskAspect: number, pictureAspect: number): Box {
  const { x, y, zoom } = place ?? CENTRED
  const ratio = maskAspect / pictureAspect
  // Fit shrinks one side to show everything; fill stretches the other side past the mask.
  const byHeight = ratio > 1 === (fit === 'fit')
  return { x: 0.5 + x, y: 0.5 + y, w: byHeight ? zoom / ratio : zoom, h: byHeight ? zoom : zoom * ratio }
}

export const inBox = (b: Box, p: Pt): boolean => Math.abs(p.x - b.x) <= b.w / 2 && Math.abs(p.y - b.y) <= b.h / 2

/** Top-left, top-right, bottom-right, bottom-left. */
export function boxCorners(b: Box): Pt[] {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: b.x + (i * b.w) / 2, y: b.y + (j * b.h) / 2 }))
}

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
  return {
    zoom: start.zoom,
    x: clamp(snapped(box.x + by.x, box.w) - 0.5, -3, 3),
    y: clamp(snapped(box.y + by.y, box.h) - 0.5, -3, 3)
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
  return { zoom, x: fixed.x + dx * k - 0.5, y: fixed.y + dy * k - 0.5 }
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
