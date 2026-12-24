import type { Look, Place } from '../../../shared/content'
import { isPicture } from '../../../shared/content'
import { sideBySide } from '../../../shared/place'
import type { ChosenVideo, LoadedPhoto } from '../../../shared/types'
import { addItem, currentOwner, findItem, patchItem, replaceImage, set, useStore } from '../store'
import { t } from '../strings'
import { videoInfo } from './media'
import { decodePhoto } from './photo'

const VIDEO = /\.(mp4|m4v|mov|webm)$/i

/** Where a new picture goes, or the item whose picture it replaces. */
interface Target {
  replace?: string
  layer?: number | 'top'
  place?: Place
}

/** A replacement sits the way the old picture did. */
function look({ replace, place }: Target): Look {
  const old = findItem(replace ?? null)?.content
  if (old && isPicture(old)) {
    const { fit, place, relief, shade, tiles, runX, runY, color } = old
    return { fit, place, relief, shade, tiles, runX, runY, color }
  }
  return place ? { fit: 'fit', place } : { fit: 'fill' }
}

async function takeImage(load: Promise<LoadedPhoto | null>, target: Target): Promise<void> {
  try {
    const file = await load
    if (!file) return
    const image = await decodePhoto(file.name, file.data, true)
    const content = { kind: 'image' as const, imageId: crypto.randomUUID(), name: file.name, ...look(target) }
    if (target.replace) replaceImage(target.replace, content, image)
    else addItem(content, { image, layer: target.layer })
  } catch {
    set({ error: t.errors.image })
  }
}

async function takeVideo(choice: ChosenVideo | null, target: Target): Promise<void> {
  if (!choice) return
  try {
    const { length } = await videoInfo(choice.path)
    const content = { kind: 'video' as const, ...choice, ...look(target) }
    if (target.replace) patchItem(target.replace, null, { content })
    else addItem(content, { duration: Number.isFinite(length) ? length : undefined, layer: target.layer })
  } catch {
    set({ error: t.errors.video })
  }
}

export const chooseImage = (replace?: string): Promise<void> => takeImage(window.api.choosePhoto(), { replace })
export const chooseVideo = async (replace?: string): Promise<void> =>
  takeVideo(await window.api.chooseVideo(), { replace })

/** Shows dropped files one after another, or all at once next to each other. */
export async function dropContent(files: File[], together: boolean): Promise<void> {
  const places = together && files.length > 1 ? sideBySide(files.length) : []
  // Read the paths now: the drop's files are gone once this event is over.
  const loads = files.map((f) =>
    VIDEO.test(f.name) ? { video: window.api.videoFile(f) } : { image: window.api.readPhoto(f) }
  )
  const { itemId } = useStore.getState()
  const items = currentOwner(useStore.getState())?.items ?? []
  const layer = together ? 'top' : (items.find((i) => i.id === itemId)?.layer ?? items[0]?.layer)
  for (const [i, load] of loads.entries()) {
    const target: Target = { layer, place: places[i] }
    if (load.video) await takeVideo(load.video, target)
    else await takeImage(load.image!, target)
  }
}
