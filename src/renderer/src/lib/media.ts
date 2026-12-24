import { runsOf } from '../../../shared/content'
import type { Item, TextContent } from '../../../shared/content'
import { TEXT_FILL, textRoom } from '../../../shared/place'

/** Address of a video on this Mac, served by the app itself. */
export const videoUrl = (path: string): string => `media://local/?path=${encodeURIComponent(path)}`

function wrap(ctx: OffscreenCanvasRenderingContext2D, text: string, width: number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.split(' ')) {
      const longer = line ? `${line} ${word}` : word
      if (line && ctx.measureText(longer).width > width) {
        lines.push(line)
        line = word
      } else line = longer
    }
    return [...lines, line]
  })
}

export interface TextLayout {
  lines: string[]
  /** From the start of the longest line to its end, in pixels. */
  length: number
  /** The picture to draw it in, in pixels. No letter reaches out of it, with accents and swashes too. */
  canvas: { width: number; height: number }
  /** Pixels in one height of the mask. */
  scale: number
  /** What it takes up, in heights of the mask. Scrolling text takes up all of its room in the direction it runs. */
  width: number
  height: number
}

interface FontSize {
  /** From one line to the next. */
  step: number
  /** How high capitals are. They stand in the middle of their line. */
  capital: number
  /** The room after the last letter, which is not part of the text. */
  extra: number
}

function setFont(ctx: OffscreenCanvasRenderingContext2D, text: TextContent, scale: number): FontSize {
  // On a Mac without this style the font itself takes over, and without the font a plain one.
  const [weight, face] = text.face === undefined ? [700, ''] : [400, `"${text.face}", `]
  const size = Math.max(Math.round(scale * (0.05 + (text.size / 100) * 0.9)), 1)
  const extra = (size * (text.spacing ?? 0)) / 100
  ctx.font = `${weight} ${size}px ${face}"${text.font}", "Helvetica Neue", sans-serif`
  ctx.letterSpacing = `${extra}px`
  return { step: size * 1.15, capital: ctx.measureText('H').actualBoundingBoxAscent, extra }
}

const MAX_SIDE = 8192
const MAX_PIXELS = 16e6
let ruler: OffscreenCanvasRenderingContext2D | undefined

/** Breaks text into lines and measures it, for a mask `aspect` times as wide as it is high. */
export function layoutText(text: TextContent, aspect: number): TextLayout {
  ruler ??= new OffscreenCanvas(1, 1).getContext('2d')!
  const ctx = ruler
  const runs = runsOf(text)
  const { side } = text
  const [long, tall] = textRoom(text.turn ?? 0, aspect)
  const measure = (scale: number): TextLayout => {
    const { step, capital, extra } = setFont(ctx, text, scale)
    // Spaces at the end of a line would push it off its place.
    const lines = runs === 'along'
      ? [text.text.replaceAll('\n', '   ')]
      : wrap(ctx, text.text, scale * long * TEXT_FILL).map((line) => line.trimEnd())
    const sizes = lines.map((line) => ctx.measureText(line))
    const length = Math.max(...sizes.map((m) => m.width - extra), step / 2)
    // How far the letters reach from the middle of the text, to the sides and up and down.
    const across = sizes.map((m) => {
      const line = m.width - extra
      const start = side === 'left' ? -length / 2 : side === 'right' ? length / 2 - line : -line / 2
      return Math.max(m.actualBoundingBoxLeft - start, m.actualBoundingBoxRight + start)
    })
    const upright = sizes.map((m, i) => {
      const base = capital / 2 + (i - (lines.length - 1) / 2) * step
      return Math.max(m.actualBoundingBoxAscent - base, m.actualBoundingBoxDescent + base)
    })
    const wide = 2 * Math.max(...across, length / 2) + 4
    const high = 2 * Math.max(...upright, (lines.length * step) / 2) + 4
    // Scrolling text is a long strip that repeats without a seam. Some of it is always in sight.
    const strip = (size: number, room: number): number => Math.max(size + scale * Math.min(long, tall) * 0.8, scale * room)
    const canvas = {
      width: Math.ceil(runs === 'along' ? strip(length, long) : wide),
      height: Math.ceil(runs === 'across' ? strip(high, tall) : high)
    }
    return {
      lines, length, canvas, scale,
      width: runs === 'along' ? long : canvas.width / scale,
      height: runs === 'across' ? tall : canvas.height / scale
    }
  }
  const scale = Math.min(1080, 2560 / long, 2560 / tall)
  const sharp = measure(scale)
  const { width, height } = sharp.canvas
  // Text too big for one picture gets a coarser one.
  const fits = Math.min(1, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_PIXELS / (width * height)))
  return fits < 1 ? measure(scale * fits * 0.98) : sharp
}

export function drawText(text: TextContent, { lines, length, canvas: { width, height }, scale }: TextLayout): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  const { step, capital, extra } = setFont(ctx, text, scale)
  const { side = 'middle' } = runsOf(text) === 'along' ? {} : text
  ctx.fillStyle = text.color
  ctx.textAlign = side === 'middle' ? 'center' : side
  const x = width / 2 + (side === 'left' ? -length / 2 : side === 'right' ? length / 2 + extra : extra / 2)
  const base = (height + capital) / 2
  lines.forEach((line, i) => ctx.fillText(line, x, base + (i - (lines.length - 1) / 2) * step))
  return canvas
}

export interface VideoInfo {
  /** Seconds. */
  length: number
  aspect: number
}

const aspects = new Map<string, number>()

/** Fails when the file is gone or cannot be played. */
export async function videoInfo(path: string): Promise<VideoInfo> {
  // A video that is already playing comes from memory, even after its file is gone. So ask for the file first.
  const file = await fetch(videoUrl(path), { headers: { Range: 'bytes=0-0' }, cache: 'no-store' })
  if (!file.ok) throw new Error('missing')
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const finish = (found: VideoInfo | null): void => {
      video.onloadeddata = video.onerror = null
      video.removeAttribute('src')
      video.load()
      if (!found) return reject(new Error('unplayable'))
      aspects.set(path, found.aspect)
      resolve(found)
    }
    video.muted = true
    video.preload = 'auto'
    video.onloadeddata = () =>
      finish(video.videoWidth ? { length: video.duration, aspect: video.videoWidth / video.videoHeight } : null)
    video.onerror = () => finish(null)
    video.src = videoUrl(path)
  })
}

/** Known once `videoInfo` has finished for this video. */
export const videoAspect = (path: string): number | undefined => aspects.get(path)

/** One hidden player per video item, kept in time with the show's clock. */
export class VideoPool {
  private players = new Map<string, { path: string; video: HTMLVideoElement }>()

  /** Loads the videos of `items` ahead of time and lets go of all others. */
  sync(items: Item[]): void {
    const wanted = new Map(items.flatMap((i) => (i.content.kind === 'video' ? [[i.id, i.content.path] as const] : [])))
    for (const [id, { path, video }] of this.players)
      if (wanted.get(id) !== path) {
        video.removeAttribute('src')
        video.load()
        this.players.delete(id)
      }
    for (const [id, path] of wanted) {
      if (this.players.has(id)) continue
      const video = document.createElement('video')
      // The projector and the preview play the same file: no sound, or it would echo.
      video.muted = true
      video.loop = true
      video.playsInline = true
      video.preload = 'auto'
      video.crossOrigin = 'anonymous'
      video.src = videoUrl(path)
      this.players.set(id, { path, video })
    }
  }

  /** The player for an item that is on screen, or null until it has a picture. */
  frame(id: string, local: number): HTMLVideoElement | null {
    const video = this.players.get(id)?.video
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null
    if (video.paused) void video.play().catch(() => {})
    const { duration } = video
    if (Number.isFinite(duration) && duration > 0 && !video.seeking) {
      const want = local % duration
      const off = Math.abs(video.currentTime - want)
      if (Math.min(off, duration - off) > 0.4) video.currentTime = want
    }
    return video
  }

  /** Stops players that are not on screen, rewound so their next turn starts without a gap. */
  rest(active: Set<string>): void {
    for (const [id, { video }] of this.players) {
      if (active.has(id) || video.paused) continue
      video.pause()
      video.currentTime = 0
    }
  }

  dispose(): void {
    this.sync([])
  }
}
