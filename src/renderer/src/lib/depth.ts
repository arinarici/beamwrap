import { distanceAt } from '../../../shared/mask'
import type { DistanceField } from '../../../shared/mask'
import type { Relief } from '../../../shared/relief'
import type { Size } from '../../../shared/surface'
import type { DepthReply, DepthRequest } from './depth.worker'
import type { Photo } from './photo'

/** The model sees the picture in patches of this many pixels. */
const PATCH = 14
const LONG_SIDE = 770
/** How much of the surroundings the model gets to see, as a share of the mask's size. */
const MARGIN = 0.15
/** Pixels this close to the mask's edge are left out: there the model blends object and background. */
const EDGE = 2

let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (data: Float32Array) => void; reject: (e: Error) => void }>()

function ask(m: Omit<DepthRequest, 'id'>): Promise<Float32Array> {
  if (!worker) {
    worker = new Worker(new URL('./depth.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<DepthReply>) => {
      const waiter = waiting.get(e.data.id)
      waiting.delete(e.data.id)
      if ('data' in e.data) waiter?.resolve(e.data.data)
      else waiter?.reject(new Error(e.data.error))
    }
  }
  const id = nextId++
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ ...m, id })
  })
}

/** The part of the photo to look at: the mask with some room around it. Null for an empty mask. */
function lookAt(field: DistanceField, grow: number, photo: Size): ({ x: number; y: number } & Size) | null {
  let left = photo.width, top = photo.height, right = -1, bottom = -1
  for (let i = 0; i < field.data.length; i++) {
    if (field.data[i] > grow) continue
    const x = field.x + (i % field.width)
    const y = field.y + Math.floor(i / field.width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = y
  }
  if (right < 0) return null
  const room = Math.max(right - left, bottom - top) * MARGIN + PATCH
  const x = Math.max(0, Math.floor(left - room))
  const y = Math.max(0, Math.floor(top - room))
  return {
    x,
    y,
    width: Math.min(photo.width, Math.ceil(right + 1 + room)) - x,
    height: Math.min(photo.height, Math.ceil(bottom + 1 + room)) - y
  }
}

/** The border of the picture is no edge: the object goes on there. */
function withoutEdge(covered: Uint8Array, width: number, height: number): Uint8Array {
  const at = (x: number, y: number): number =>
    covered[Math.min(Math.max(y, 0), height - 1) * width + Math.min(Math.max(x, 0), width - 1)]
  const steps = [-EDGE, 0, EDGE]
  return covered.map((v, i) => {
    const x = i % width
    const y = Math.floor(i / width)
    return v && steps.every((dy) => steps.every((dx) => at(x + dx, y + dy))) ? 1 : 0
  })
}

/**
 * Reads the shape of what a mask covers. Each mask gets a close look of its
 * own, because in the whole photo a guitar is too small for its details.
 */
export async function readRelief(photo: Photo, field: DistanceField, grow: number): Promise<Relief | null> {
  const part = lookAt(field, grow, photo)
  if (!part) return null
  const scale = LONG_SIDE / Math.max(part.width, part.height)
  const patches = (side: number): number => Math.max(Math.round((side * scale) / PATCH), 4) * PATCH
  const width = patches(part.width)
  const height = patches(part.height)
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(photo.bitmap, part.x, part.y, part.width, part.height, 0, 0, width, height)
  const covered = new Uint8Array(width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const px = Math.floor(part.x + ((x + 0.5) * part.width) / width)
      const py = Math.floor(part.y + ((y + 0.5) * part.height) / height)
      covered[y * width + x] = distanceAt(field, px, py) <= grow ? 1 : 0
    }
  const inner = withoutEdge(covered, width, height)
  // Something as thin as a string is all edge.
  const inside = inner.includes(1) ? inner : covered
  const data = await ask({ pixels: ctx.getImageData(0, 0, width, height).data, inside, width, height })
  return {
    width,
    height,
    data,
    inside,
    box: [part.x / photo.width, part.y / photo.height, part.width / photo.width, part.height / photo.height]
  }
}
