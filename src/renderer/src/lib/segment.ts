import type { Click, GuessSize } from '../../../shared/types'
import type { Photo } from './photo'
import { photoPixels } from './photo'
import type { SegmentReply, SegmentRequest } from './segment.worker'

interface Guesses {
  masks: Uint8Array[]
  scores: number[]
}

let worker: Worker | null = null
let photo: Photo | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (g: Guesses) => void; reject: (e: Error) => void }>()
let photoWaiter: { resolve: () => void; reject: (e: Error) => void } | null = null

function send(m: SegmentRequest): void {
  if (!worker) {
    worker = new Worker(new URL('./segment.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<SegmentReply>) => {
      const r = e.data
      if (r.type === 'photo-ready') photoWaiter?.resolve()
      else if (r.type === 'guesses') waiting.get(r.id)?.resolve(r)
      else if (r.id === null) {
        photo = null
        photoWaiter?.reject(new Error(r.message))
      } else waiting.get(r.id)?.reject(new Error(r.message))
      if ('id' in r && r.id !== null) waiting.delete(r.id)
    }
  }
  worker.postMessage(m)
}

/** Reads the photo once; every click after that is fast. */
export function preparePhoto(next: Photo): Promise<void> {
  if (photo === next) return Promise.resolve()
  photo = next
  return new Promise((resolve, reject) => {
    photoWaiter = { resolve, reject }
    send({ type: 'photo', pixels: photoPixels(next), width: next.width, height: next.height })
  })
}

export async function segment(clicks: Click[], size: GuessSize): Promise<Uint8Array> {
  const id = nextId++
  const { masks, scores } = await new Promise<Guesses>((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    send({ type: 'clicks', id, clicks })
  })
  if (size === 'auto') return masks[scores.indexOf(Math.max(...scores))]
  const area = (m: Uint8Array): number => m.reduce((sum, v) => sum + v, 0)
  const bySize = masks.map((m) => ({ m, a: area(m) })).sort((a, b) => a.a - b.a)
  return bySize[{ small: 0, medium: 1, large: 2 }[size]].m
}
