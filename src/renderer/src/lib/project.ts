import { relink } from '../../../shared/align'
import { isEffect, isValidItem } from '../../../shared/content'
import type { Item } from '../../../shared/content'
import { tidyGroups } from '../../../shared/group'
import type { Group } from '../../../shared/group'
import { isUsableQuad } from '../../../shared/geometry'
import { ADD, KEEP, isFilled, maskCorners, outline } from '../../../shared/mask'
import type { MaskLayers } from '../../../shared/mask'
import { corner, encloses, fillShapes } from '../../../shared/shape'
import type { Shape } from '../../../shared/shape'
import { STILL_SOUND, readException, readReaction, readSound } from '../../../shared/react'
import type { SoundSettings } from '../../../shared/react'
import { isShader } from '../../../shared/shader'
import type { Shader } from '../../../shared/shader'
import type { Size, Surface } from '../../../shared/surface'
import type { MaskInfo } from '../../../shared/types'
import type { Photo } from './photo'
import { restorePhoto } from './photo'

export type Mask = MaskInfo & { layers: MaskLayers }

/** What undo, save and autosave cover. */
export interface Doc {
  photo: Photo | null
  /** From the back to the front. Lists of masks show the front one first. */
  masks: Mask[]
  groups: Group[]
  shared: Surface | null
  /** Pictures used as content, by id. */
  images: Record<string, Photo>
  /** Effects made from pasted code, by id. */
  shaders: Record<string, Shader>
  sound: SoundSettings
}

export const EMPTY_DOC: Doc = { photo: null, masks: [], groups: [], shared: null, images: {}, shaders: {}, sound: STILL_SOUND }

/** What masks did not have from the start. */
type Later = 'shapes' | 'items' | 'part' | 'follows' | 'group' | 'through' | 'reaction' | 'exception'

/**
 * Version 1 had no `shapes`: drawn outlines were stored as brush work.
 * Version 2 had no `items` or `images`.
 * Version 3 had no `layer` on items, nor `place` on pictures.
 * Version 4 had no `part` on masks, nor `relief` on effects.
 * Version 5 had no `follows` on masks, nor `turn` on pictures and text.
 * Version 6 had no `groups`, nor `group` on masks.
 * Version 7 had no `shaders`.
 * Version 8 had no `turn` on effects, nor `face`, `spacing` or `side` on text.
 * Version 9 had no `x` and `y` on text.
 * Version 10 had no text that scrolls up or down.
 * Version 11 had no `relief` and `shade` on images and videos.
 * Version 12 had no `through` on masks.
 * Version 13 had no `tiles`, `runX`, `runY` and `color` on images and videos.
 * Version 14 had no `file` on the photo.
 * Version 15 had no `sound`, nor `reaction` on masks and groups, nor `exception` on masks.
 */
interface ProjectFile {
  /** The app's first name. It stays, so that every project opens in every version that can read it. */
  app: 'projection-mapper'
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16
  photo: { name: string; data: string; file?: Size } | null
  masks: (Omit<MaskInfo, Later> & Partial<Pick<MaskInfo, Later>> & { auto: string; edits: string })[]
  groups?: (Omit<Group, 'reaction'> & Partial<Pick<Group, 'reaction'>>)[]
  sound?: SoundSettings
  images?: Record<string, { name: string; data: string }>
  shaders?: Record<string, Shader>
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

/** Ids of the images and shaders that something shows. */
function used(doc: Doc): Set<string> {
  const contents = [...doc.masks, ...doc.groups].flatMap((m) => m.items.map((i) => i.content))
  return new Set(contents.flatMap((c) => (c.kind === 'image' ? [c.imageId] : c.kind === 'shader' ? [c.shaderId] : [])))
}

export async function serialize(doc: Doc): Promise<string> {
  const ids = used(doc)
  const file: ProjectFile = {
    app: 'projection-mapper',
    version: 16,
    photo: doc.photo && { name: doc.photo.name, data: doc.photo.data.toBase64(), file: doc.photo.file },
    masks: await Promise.all(
      doc.masks.map(async ({ layers, ...info }) => ({
        ...info,
        auto: await pack(layers.auto),
        edits: await pack(layers.edits)
      }))
    ),
    groups: doc.groups,
    shared: doc.shared,
    sound: doc.sound,
    images: Object.fromEntries(
      [...ids].flatMap((id) => {
        const image = doc.images[id]
        return image ? [[id, { name: image.name, data: image.data.toBase64() }]] : []
      })
    ),
    shaders: Object.fromEntries(Object.entries(doc.shaders).filter(([id]) => ids.has(id)))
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
  if (file.app !== 'projection-mapper' || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(file.version)) throw new Error('Unknown format')
  if (!file.photo) return EMPTY_DOC
  const { file: size } = file.photo
  if (size && ![size.width, size.height].every((v) => Number.isInteger(v) && v > 0)) throw new Error('Bad photo')
  const photo = await restorePhoto(file.photo.name, Uint8Array.fromBase64(file.photo.data), size)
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
  const { shaders = {} } = file
  // An effect this version does not have is no reason to lose a whole project.
  const known = (items: Item[]): Item[] =>
    items.map((i) => (i.content.kind === 'effect' && !isEffect(i.content.effect) ? { ...i, content: { ...i.content, effect: 'waves' } } : i))
  if (!Object.values(shaders).every(isShader)) throw new Error('Bad effect')
  const checkItems = (items: Item[]): void => {
    if (!items.every((i) => isValidItem(i, (kind, id) => id in (kind === 'image' ? images : shaders)))) throw new Error('Bad content')
  }
  const groups = (file.groups ?? []).map(({ id, name, items: saved, whole, reaction }): Group => {
    if (typeof id !== 'string' || typeof name !== 'string' || typeof whole !== 'boolean') throw new Error('Bad group')
    const items = known(saved)
    checkItems(items)
    return { id, name, items, whole, reaction: readReaction(reaction) }
  })
  // Most masks have a blank layer or two. Layers never change in place, so equal ones can be the same.
  const unpacked = new Map<string, Promise<Uint8Array>>()
  const layer = (text: string): Promise<Uint8Array> => {
    if (!unpacked.has(text)) unpacked.set(text, unpack(text))
    return unpacked.get(text)!
  }
  const masks = await Promise.all(
    file.masks.map(async ({
      auto, edits, shapes = [], items: saved = [], part = null, follows = null, group = null, through = false,
      reaction: savedReaction, exception: savedException, ...rest
    }): Promise<Mask> => {
      const info = { ...rest, reaction: readReaction(savedReaction), exception: readException(savedException) }
      checkSurface(info.own)
      if (typeof through !== 'boolean') throw new Error('Bad mask')
      if (!/^#[0-9a-f]{6}$/i.test(info.color)) throw new Error('Bad color')
      checkShapes(shapes)
      for (let p = part; p; p = p.parent) if (p.outline) checkShapes([p.outline])
      const items = known(saved).map((i) => ({ ...i, layer: i.layer ?? 0 }))
      checkItems(items)
      const layers: MaskLayers = {
        width,
        height,
        auto: await layer(auto),
        shapes: fillShapes(shapes, width, height),
        edits: await layer(edits)
      }
      if (layers.auto.length !== width * height || layers.edits.length !== width * height) throw new Error('Bad mask')
      const recovered = file.version === 1 ? recoverShape(layers) : null
      if (!recovered) return { ...info, follows, group, shapes, items, part, through, layers }
      return {
        ...info,
        follows,
        group,
        shapes: [recovered],
        items,
        part,
        through,
        layers: {
          ...layers,
          shapes: fillShapes([recovered], width, height),
          edits: new Uint8Array(width * height)
        }
      }
    })
  )
  return tidyGroups({ photo, masks: relink(masks, masks), groups, shared: file.shared, images, shaders, sound: readSound(file.sound) })
}
