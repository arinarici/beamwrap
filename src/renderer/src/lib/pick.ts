import type { Content } from '../../../shared/content'
import type { ChosenVideo, LoadedPhoto } from '../../../shared/types'
import { addItem, patchItem, replaceImage, set } from '../store'
import { t } from '../strings'
import { videoUrl } from './media'
import { decodePhoto } from './photo'

const VIDEO = /\.(mp4|m4v|mov|webm)$/i

/** Length in seconds. Fails when the file is gone or cannot be played. */
export function videoLength(path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const finish = (length: number | null): void => {
      video.onloadeddata = video.onerror = null
      video.removeAttribute('src')
      video.load()
      if (length === null) reject(new Error('unplayable'))
      else resolve(length)
    }
    video.muted = true
    video.preload = 'auto'
    video.onloadeddata = () => finish(video.videoWidth ? video.duration : null)
    video.onerror = () => finish(null)
    video.src = videoUrl(path)
  })
}

/** Adds the picture to the current mask, or puts it in place of an item's picture. */
async function takeImage(load: Promise<LoadedPhoto | null>, itemId?: string): Promise<void> {
  try {
    const file = await load
    if (!file) return
    // A projector shows black as no light, so clear parts stay clear.
    const image = await decodePhoto(file.name, file.data, '#000')
    const content: Content = { kind: 'image', imageId: crypto.randomUUID(), name: file.name, fit: 'fill' }
    if (itemId) replaceImage(itemId, content, image)
    else addItem(content, { image })
  } catch {
    set({ error: t.errors.image })
  }
}

async function takeVideo(choice: ChosenVideo | null, itemId?: string): Promise<void> {
  if (!choice) return
  try {
    const length = await videoLength(choice.path)
    const content: Content = { kind: 'video', ...choice, fit: 'fill' }
    if (itemId) patchItem(itemId, null, { content })
    else addItem(content, { duration: Number.isFinite(length) ? length : undefined })
  } catch {
    set({ error: t.errors.video })
  }
}

export const chooseImage = (itemId?: string): Promise<void> => takeImage(window.api.choosePhoto(), itemId)
export const chooseVideo = async (itemId?: string): Promise<void> =>
  takeVideo(await window.api.chooseVideo(), itemId)

export function dropContent(file: File): Promise<void> {
  return VIDEO.test(file.name) ? takeVideo(window.api.videoFile(file)) : takeImage(window.api.readPhoto(file))
}
