import { isUsableQuad } from '../../../shared/geometry'
import type { MaskLayers } from '../../../shared/mask'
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
}

export const EMPTY_DOC: Doc = { photo: null, masks: [], shared: null }

interface FileV1 {
  app: 'projection-mapper'
  version: 1
  photo: { name: string; data: string } | null
  masks: (MaskInfo & { auto: string; edits: string })[]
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

export async function serialize(doc: Doc): Promise<string> {
  const file: FileV1 = {
    app: 'projection-mapper',
    version: 1,
    photo: doc.photo && { name: doc.photo.name, data: doc.photo.data.toBase64() },
    masks: await Promise.all(
      doc.masks.map(async ({ layers, ...info }) => ({
        ...info,
        auto: await pack(layers.auto),
        edits: await pack(layers.edits)
      }))
    ),
    shared: doc.shared
  }
  return JSON.stringify(file)
}

function checkSurface(s: Surface | null): void {
  if (!s) return
  const count = s.grid ? (s.grid + 1) ** 2 : 0
  const ok = [0, 4, 6].includes(s.grid) && s.offsets.length === count && isUsableQuad(s.src) && isUsableQuad(s.dst)
  if (!ok) throw new Error('Bad alignment')
}

/** Throws on anything that is not a complete project. */
export async function deserialize(text: string): Promise<Doc> {
  const file = JSON.parse(text) as FileV1
  if (file.app !== 'projection-mapper' || file.version !== 1) throw new Error('Unknown format')
  if (!file.photo) return EMPTY_DOC
  const photo = await restorePhoto(file.photo.name, Uint8Array.fromBase64(file.photo.data))
  if (!file.shared) throw new Error('No alignment')
  checkSurface(file.shared)
  const { width, height } = photo
  const masks = await Promise.all(
    file.masks.map(async ({ auto, edits, ...info }) => {
      checkSurface(info.own)
      if (!/^#[0-9a-f]{6}$/i.test(info.color)) throw new Error('Bad color')
      const layers = { width, height, auto: await unpack(auto), edits: await unpack(edits) }
      if (layers.auto.length !== width * height || layers.edits.length !== width * height) throw new Error('Bad mask')
      return { ...info, layers }
    })
  )
  return { photo, masks, shared: file.shared }
}
