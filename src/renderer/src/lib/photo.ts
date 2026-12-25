import type { Size } from '../../../shared/surface'

export interface Photo extends Size {
  name: string
  /** Encoded image at working size, for saving and for the projector window. */
  data: Uint8Array
  bitmap: ImageBitmap
  /** Size of the file it was made from, which may be larger. Unset when a project from before version 15 does not say. */
  file?: Size
}

/** Enough for a full HD projector, small enough that every edit stays instant. */
const MAX_SIDE = 1920

/** Drawing code expects colors already multiplied by their opacity. */
export const decodeImage = (data: Uint8Array): Promise<ImageBitmap> =>
  createImageBitmap(new Blob([data as BlobPart]), { premultiplyAlpha: 'premultiply' })

/** The wall photo gets a white background. Content keeps its transparent parts. */
export async function decodePhoto(name: string, data: Uint8Array, keepAlpha = false): Promise<Photo> {
  const full = await createImageBitmap(new Blob([data as BlobPart]))
  const scale = Math.min(1, MAX_SIDE / Math.max(full.width, full.height))
  const width = Math.max(1, Math.round(full.width * scale))
  const height = Math.max(1, Math.round(full.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  if (!keepAlpha) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(full, 0, 0, width, height)
  const file = { width: full.width, height: full.height }
  full.close()
  const blob = await canvas.convertToBlob({ type: keepAlpha ? 'image/webp' : 'image/jpeg', quality: 0.92 })
  return restorePhoto(name, new Uint8Array(await blob.arrayBuffer()), file)
}

export async function restorePhoto(name: string, data: Uint8Array, file?: Size): Promise<Photo> {
  const bitmap = await decodeImage(data)
  return { name, data, bitmap, width: bitmap.width, height: bitmap.height, file }
}

export function photoPixels(photo: Photo): Uint8ClampedArray {
  const ctx = new OffscreenCanvas(photo.width, photo.height).getContext('2d')!
  ctx.drawImage(photo.bitmap, 0, 0)
  return ctx.getImageData(0, 0, photo.width, photo.height).data
}
