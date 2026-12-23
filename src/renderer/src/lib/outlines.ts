import { readSvg } from '../../../shared/svg'
import { addOutlines, useStore } from '../store'
import type { Photo } from './photo'

const HAS_SVG = /<(\w+:)?svg[\s>]/i
export const holdsSvg = (text: string): boolean => HAS_SVG.test(text)

/** Turns an SVG into masks, unless it has no outlines. `title` names their group when the SVG has no groups. */
export function takeOutlines(text: string, title: string | null): boolean {
  const { photo } = useStore.getState().doc
  return !!photo && addOutlines(readSvg(text, photo), title)
}

export async function takeSvgFile(file: File): Promise<boolean> {
  return takeOutlines(await file.text(), file.name.replace(/\.\w+$/, ''))
}

const STEP = 100

/** The photo with a ruler in photo pixels over it. AIs aim much better with numbers in sight. */
export async function rulerPicture(photo: Photo, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  const { width, height } = photo
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(photo.bitmap, 0, 0)
  for (const [color, w] of [['rgb(0 0 0 / 0.35)', 3], ['rgb(0 255 255 / 0.6)', 1]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = w
    ctx.beginPath()
    for (let x = STEP; x < width; x += STEP) ctx.moveTo(x, 0), ctx.lineTo(x, height)
    for (let y = STEP; y < height; y += STEP) ctx.moveTo(0, y), ctx.lineTo(width, y)
    ctx.stroke()
  }
  ctx.font = '600 17px Menlo, monospace'
  ctx.textBaseline = 'top'
  const label = (text: string, x: number, y: number): void => {
    ctx.fillStyle = 'rgb(0 0 0 / 0.7)'
    ctx.fillRect(x, y, ctx.measureText(text).width + 6, 20)
    ctx.fillStyle = '#7ff'
    ctx.fillText(text, x + 3, y + 2)
  }
  // Repeated further in, so that the nearest number is never far away.
  for (let y = 0; y < height; y += STEP * 5) for (let x = STEP; x < width; x += STEP) label(`x${x}`, x + 2, y + 2)
  for (let x = 0; x < width; x += STEP * 5) for (let y = STEP; y < height; y += STEP) label(`y${y}`, x + 2, y + (y % (STEP * 5) ? 2 : 24))
  return canvas.convertToBlob({ type, quality: 0.92 })
}
