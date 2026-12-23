import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, isAbsolute } from 'node:path'
import { Readable } from 'node:stream'

const TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm'
}

export const VIDEO_EXTENSIONS = Object.keys(TYPES).map((e) => e.slice(1))

/**
 * Streams a video from disk to the app's own windows. Supports byte ranges,
 * which players need for looping and seeking. Serves nothing but videos.
 */
export async function serveVideo(request: Request): Promise<Response> {
  const headers: Record<string, string> = { 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes' }
  const path = new URL(request.url).searchParams.get('path') ?? ''
  const type = TYPES[extname(path).toLowerCase()]
  const info = type && isAbsolute(path) ? await stat(path).catch(() => null) : null
  if (!info?.isFile()) return new Response(null, { status: 404, headers })
  headers['Content-Type'] = type

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') ?? '')
  let start = 0
  let end = info.size - 1
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1])
      if (range[2]) end = Math.min(Number(range[2]), end)
    } else start = Math.max(info.size - Number(range[2]), 0)
    if (start > end) {
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${info.size}` } })
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`
  }
  headers['Content-Length'] = String(end - start + 1)
  const file = createReadStream(path, { start, end })
  // Players drop connections all the time while seeking.
  file.on('error', () => {})
  return new Response(Readable.toWeb(file) as ReadableStream, { status: range ? 206 : 200, headers })
}
