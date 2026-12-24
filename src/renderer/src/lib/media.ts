import type { Content, Item } from '../../../shared/content'

type TextContent = Extract<Content, { kind: 'text' }>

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

/**
 * Draws text for a room `tall` times as high as the mask and `aspect` times as
 * wide as it is high itself. Scrolling text becomes one long strip that repeats
 * without a seam.
 */
export function drawText(content: TextContent, aspect: number, tall: number): OffscreenCanvas {
  const scrolls = content.scroll !== 'off'
  let height = Math.round(Math.min(1080 * tall, 2560 / aspect, 2560))
  const canvas = new OffscreenCanvas(1, 1)
  const ctx = canvas.getContext('2d')!
  const share = (0.05 + (content.size / 100) * 0.9) / tall
  // On a Mac without this style the font itself takes over, and without the font a plain one.
  const [weight, face] = content.face === undefined ? [700, ''] : [400, `"${content.face}", `]
  /** Gives back how much wider the letters' spacing makes the text at its end. */
  const setFont = (): number => {
    const size = Math.round(height * share)
    const spacing = (size * (content.spacing ?? 0)) / 100
    ctx.font = `${weight} ${size}px ${face}"${content.font}", "Helvetica Neue", sans-serif`
    ctx.letterSpacing = `${spacing}px`
    return spacing
  }
  const single = content.text.replaceAll('\n', '   ')
  setFont()
  let width = Math.round(height * aspect)
  if (scrolls) {
    const strip = (): number => Math.max(ctx.measureText(single).width + height * 0.8, height * aspect)
    if (strip() > 8192) {
      height = Math.floor((height * 8192) / strip())
      setFont()
    }
    width = Math.min(Math.ceil(strip()), 8192)
  }
  canvas.width = Math.max(width, 2)
  canvas.height = Math.max(height, 2)
  // Resizing resets the context.
  const extra = setFont()
  const { side = 'middle' } = scrolls ? {} : content
  ctx.fillStyle = content.color
  ctx.textAlign = side === 'middle' ? 'center' : side
  ctx.textBaseline = 'middle'
  // Spaces at the end of a line would push it off its place.
  const lines = scrolls ? [single] : wrap(ctx, content.text, width * 0.94).map((line) => line.trimEnd())
  const lineHeight = height * share * 1.15
  // The last letter has room after it as well, which is not part of the text.
  const x = side === 'left' ? width * 0.03 : side === 'right' ? width * 0.97 + extra : (width + extra) / 2
  lines.forEach((line, i) => ctx.fillText(line, x, height / 2 + (i - (lines.length - 1) / 2) * lineHeight))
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
