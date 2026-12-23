import { relink } from '../../../shared/align'
import { isValidItem } from '../../../shared/content'
import { isUsableQuad } from '../../../shared/geometry'
import { ADD, KEEP, isFilled, maskCorners, outline } from '../../../shared/mask'
import type { MaskLayers } from '../../../shared/mask'
import { corner, encloses, fillShapes } from '../../../shared/shape'
import type { Shape } from '../../../shared/shape'
import type { Surface } from '../../../shared/surface'
import type { MaskInfo } from '../../../shared/types'
import type { Photo } from './photo'
import { restorePhoto } from './photo'

export type Mask = MaskInfo & { layers: MaskLayers }

/** What undo, save and autosave cover. */
export interface Doc {
  photo: Photo | null
  masks: Mask[]
  shared: Surface | null
  /** Pictures used as content, by id. */
  images: Record<string, Photo>
}

export const EMPTY_DOC: Doc = { photo: null, masks: [], shared: null, images: {} }

/**
 * Version 1 had no `shapes`: drawn outlines were stored as brush work.
 * Version 2 had no `items` or `images`.
 * Version 3 had no `layer` on items, nor `place` on pictures.
 * Version 4 had no `part` on masks, nor `relief` on effects.
 * Version 5 had no `follows` on masks, nor `turn` on pictures and text.
 */
interface ProjectFile {
  app: 'projection-mapper'
  version: 1 | 2 | 3 | 4 | 5 | 6
  photo: { name: string; data: string } | null
  masks: (Omit<MaskInfo, 'shapes' | 'items' | 'part' | 'follows'> &
    Partial<Pick<MaskInfo, 'shapes' | 'items' | 'part' | 'follows'>> & { auto: string; edits: string })[]
  images?: Record<string, { name: string; data: string }>
  shared: Surface | null
}

async function pipe(data: Uint8Array, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(through as ReadableWritablePair<Uint8Array, Uint8Array>)
  return new Uint8Array(await new Response(stream as BodyInit).arrayBuffer())
}

// Layers never change in place, so autosave only packs the ones that are new.
const packed = new WeakMap<Uint8Array, Promise<string>>()

function pack(data: Uint8Array): Promise<string> {
  let text = packed.get(data)
  if (!text) {
    text = pipe(data, new CompressionStream('gzip')).then((d) => d.toBase64())
    packed.set(data, text)
  }
  return text
}

const unpack = (text: string): Promise<Uint8Array> => pipe(Uint8Array.fromBase64(text), new DecompressionStream('gzip'))

function usedImages(masks: Mask[]): Set<string> {
  return new Set(masks.flatMap((m) => m.items.flatMap((i) => (i.content.kind === 'image' ? [i.content.imageId] : []))))
}

export async function serialize(doc: Doc): Promise<string> {
  const file: ProjectFile = {
    app: 'projection-mapper',
    version: 6,
    photo: doc.photo && { name: doc.photo.name, data: doc.photo.data.toBase64() },
    masks: await Promise.all(
      doc.masks.map(async ({ layers, ...info }) => ({
        ...info,
        auto: await pack(layers.auto),
        edits: await pack(layers.edits)
      }))
    ),
    shared: doc.shared,
    images: Object.fromEntries(
      [...usedImages(doc.masks)].flatMap((id) => {
        const image = doc.images[id]
        return image ? [[id, { name: image.name, data: image.data.toBase64() }]] : []
      })
    )
  }
  return JSON.stringify(file)
}

function checkSurface(s: Surface | null): void {
  if (!s) return
  const count = s.grid ? (s.grid + 1) ** 2 : 0
  const ok = [0, 4, 6].includes(s.grid) && s.offsets.length === count && isUsableQuad(s.src) && isUsableQuad(s.dst)
  if (!ok) throw new Error('Bad alignment')
}

function checkShapes(shapes: Shape[]): void {
  const isPoint = (p: { x: number; y: number } | null): boolean =>
    p !== null && Number.isFinite(p.x) && Number.isFinite(p.y)
  const ok = shapes.every(
    (s) =>
      typeof s.id === 'string' &&
      encloses(s.points) &&
      s.points.every((p) => isPoint(p) && (p.in === null || isPoint(p.in)) && (p.out === null || isPoint(p.out)))
  )
  if (!ok) throw new Error('Bad shape')
}

/**
 * A four-cornered outline drawn before shapes were editable, turned back into
 * one. Returns null for anything that is not clearly four straight edges.
 */
function recoverShape(layers: MaskLayers): Shape | null {
  if (layers.auto.includes(1) || layers.edits.some((v) => v !== KEEP && v !== ADD)) return null
  const corners = maskCorners([outline(layers)])
  if (!corners) return null
  const shape: Shape = { id: crypto.randomUUID(), points: corners.map(corner) }
  const drawn = fillShapes([shape], layers.width, layers.height)
  let filled = 0
  let wrong = 0
  for (let i = 0; i < drawn.length; i++) {
    const on = isFilled(layers, i)
    if (on) filled++
    if (on !== (drawn[i] === 1)) wrong++
  }
  return wrong < filled * 0.01 ? shape : null
}

/** Throws on anything that is not a complete project. */
export async function deserialize(text: string): Promise<Doc> {
  const file = JSON.parse(text) as ProjectFile
  if (file.app !== 'projection-mapper' || ![1, 2, 3, 4, 5, 6].includes(file.version)) throw new Error('Unknown format')
  if (!file.photo) return EMPTY_DOC
  const photo = await restorePhoto(file.photo.name, Uint8Array.fromBase64(file.photo.data))
  if (!file.shared) throw new Error('No alignment')
  checkSurface(file.shared)
  const { width, height } = photo
  const images = Object.fromEntries(
    await Promise.all(
      Object.entries(file.images ?? {}).map(
        async ([id, i]) => [id, await restorePhoto(i.name, Uint8Array.fromBase64(i.data))] as const
      )
    )
  )
  const masks = await Promise.all(
    file.masks.map(async ({ auto, edits, shapes = [], items: saved = [], part = null, follows = null, ...info }): Promise<Mask> => {
      checkSurface(info.own)
      if (!/^#[0-9a-f]{6}$/i.test(info.color)) throw new Error('Bad color')
      checkShapes(shapes)
      for (let p = part; p; p = p.parent) if (p.outline) checkShapes([p.outline])
      const items = saved.map((i) => ({ ...i, layer: i.layer ?? 0 }))
      if (!items.every((i) => isValidItem(i, (id) => id in images))) throw new Error('Bad content')
      const layers: MaskLayers = {
        width,
        height,
        auto: await unpack(auto),
        shapes: fillShapes(shapes, width, height),
        edits: await unpack(edits)
      }
      if (layers.auto.length !== width * height || layers.edits.length !== width * height) throw new Error('Bad mask')
      const recovered = file.version === 1 ? recoverShape(layers) : null
      if (!recovered) return { ...info, follows, shapes, items, part, layers }
      return {
        ...info,
        follows,
        shapes: [recovered],
        items,
        part,
        layers: {
          ...layers,
          shapes: fillShapes([recovered], width, height),
          edits: new Uint8Array(width * height)
        }
      }
    })
  )
  return { photo, masks: relink(masks, masks), shared: file.shared, images }
}
