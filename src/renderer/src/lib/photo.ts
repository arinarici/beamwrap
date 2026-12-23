import type { Size } from '../../../shared/surface'

export interface Photo extends Size {
  name: string
  /** JPEG bytes at working size, for saving and for the projector window. */
  data: Uint8Array
  bitmap: ImageBitmap
}

/** Enough for a full HD projector, small enough that every edit stays instant. */
const MAX_SIDE = 1920

/** Transparent parts take the `background` color. */
export async function decodePhoto(name: string, data: Uint8Array, background = '#fff'): Promise<Photo> {
  const full = await createImageBitmap(new Blob([data as BlobPart]))
  const scale = Math.min(1, MAX_SIDE / Math.max(full.width, full.height))
  const width = Math.max(1, Math.round(full.width * scale))
  const height = Math.max(1, Math.round(full.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(full, 0, 0, width, height)
  full.close()
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
  return {
    name,
    width,
    height,
    data: new Uint8Array(await blob.arrayBuffer()),
    bitmap: await createImageBitmap(canvas)
  }
}

export async function restorePhoto(name: string, data: Uint8Array): Promise<Photo> {
  const bitmap = await createImageBitmap(new Blob([data as BlobPart]))
  return { name, data, bitmap, width: bitmap.width, height: bitmap.height }
}

export function photoPixels(photo: Photo): Uint8ClampedArray {
  const ctx = new OffscreenCanvas(photo.width, photo.height).getContext('2d')!
  ctx.drawImage(photo.bitmap, 0, 0)
  return ctx.getImageData(0, 0, photo.width, photo.height).data
}
