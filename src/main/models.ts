import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join, normalize, sep } from 'node:path'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { app, net } from 'electron'
import { SEGMENT_MODEL } from '../shared/models'
import type { ModelStatus } from '../shared/types'

const root = (): string => join(app.getPath('userData'), 'models')
const local = (path: string): string => join(root(), SEGMENT_MODEL.id, path)

let current: ModelStatus = { state: 'missing' }
let running: Promise<void> | null = null

async function isPresent(file: { path: string; size?: number }): Promise<boolean> {
  try {
    const info = await stat(local(file.path))
    return file.size === undefined ? info.size > 0 : info.size === file.size
  } catch {
    return false
  }
}

export async function modelStatus(): Promise<ModelStatus> {
  if (current.state === 'downloading') return current
  const present = await Promise.all(SEGMENT_MODEL.files.map(isPresent))
  if (present.every(Boolean)) current = { state: 'ready' }
  else if (current.state === 'ready') current = { state: 'missing' }
  return current
}

export function downloadModel(notify: (s: ModelStatus) => void): Promise<void> {
  running ??= download((s) => {
    current = s
    notify(s)
  }).finally(() => {
    running = null
  })
  return running
}

async function download(set: (s: ModelStatus) => void): Promise<void> {
  const total = SEGMENT_MODEL.files.reduce((sum, f) => sum + (f.size ?? 0), 0)
  let received = 0
  let lastNotice = 0
  set({ state: 'downloading', received, total })
  try {
    for (const file of SEGMENT_MODEL.files) {
      if (await isPresent(file)) {
        received += file.size ?? 0
        continue
      }
      const target = local(file.path)
      const partial = `${target}.part`
      await mkdir(dirname(target), { recursive: true })
      const url = `https://huggingface.co/${SEGMENT_MODEL.id}/resolve/${SEGMENT_MODEL.revision}/${file.path}`
      const response = await net.fetch(url)
      if (!response.ok || !response.body) throw new Error(`Server answered ${response.status}`)
      const hash = createHash('sha256')
      const out = createWriteStream(partial)
      try {
        const failed = once(out, 'error').then(([e]) => Promise.reject(e))
        failed.catch(() => {})
        for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
          hash.update(chunk)
          if (!out.write(chunk)) await Promise.race([once(out, 'drain'), failed])
          if (file.size) received += chunk.length
          if (Date.now() - lastNotice > 100) {
            lastNotice = Date.now()
            set({ state: 'downloading', received, total })
          }
        }
        out.end()
        await Promise.race([once(out, 'close'), failed])
        if (file.sha256 && hash.digest('hex') !== file.sha256) throw new Error('The download was damaged')
        await rename(partial, target)
      } finally {
        out.destroy()
        await rm(partial, { force: true })
      }
    }
    set({ state: 'ready' })
  } catch (e) {
    set({ state: 'error', message: e instanceof Error ? e.message : String(e) })
  }
}

/** Serves downloaded model files to the renderer. Never touches the network. */
export async function serveModel(request: Request): Promise<Response> {
  const headers = { 'Access-Control-Allow-Origin': '*' }
  const path = normalize(join(root(), decodeURIComponent(new URL(request.url).pathname)))
  if (!path.startsWith(root() + sep) || !existsSync(path)) return new Response(null, { status: 404, headers })
  const file = await net.fetch(pathToFileURL(path).toString())
  return new Response(file.body, {
    headers: { ...headers, 'Content-Length': String((await stat(path)).size) }
  })
}
