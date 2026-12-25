import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, net } from 'electron'
import { MODELS } from '../shared/models'
import type { ModelName } from '../shared/models'
import type { ModelStatus } from '../shared/types'
import { download } from './download'

const root = (): string => join(app.getPath('userData'), 'models')
const local = (name: ModelName, path: string): string => join(root(), MODELS[name].id, path)

const current: Record<ModelName, ModelStatus> = { segment: { state: 'missing' }, depth: { state: 'missing' } }
const running = new Map<ModelName, Promise<void>>()

async function isPresent(name: ModelName, file: { path: string; size?: number }): Promise<boolean> {
  try {
    const info = await stat(local(name, file.path))
    return file.size === undefined ? info.size > 0 : info.size === file.size
  } catch {
    return false
  }
}

export async function modelStatus(name: ModelName): Promise<ModelStatus> {
  if (running.has(name)) return current[name]
  const present = await Promise.all(MODELS[name].files.map((f) => isPresent(name, f)))
  if (present.every(Boolean)) current[name] = { state: 'ready' }
  else if (current[name].state === 'ready') current[name] = { state: 'missing' }
  return current[name]
}

export function downloadModel(name: ModelName, notify: (s: ModelStatus) => void): Promise<void> {
  const going =
    running.get(name) ??
    fetchModel(name, (s) => {
      current[name] = s
      notify(s)
    }).finally(() => running.delete(name))
  running.set(name, going)
  return going
}

async function fetchModel(name: ModelName, set: (s: ModelStatus) => void): Promise<void> {
  const { id, revision, files } = MODELS[name]
  const total = files.reduce((sum, f) => sum + (f.size ?? 0), 0)
  let received = 0
  let lastNotice = 0
  set({ state: 'downloading', received, total })
  try {
    for (const file of files) {
      if (await isPresent(name, file)) {
        received += file.size ?? 0
        continue
      }
      const target = local(name, file.path)
      const url = `https://huggingface.co/${id}/resolve/${revision}/${file.path}`
      await download(url, target, file.sha256, (count) => {
        if (file.size) received += count
        if (Date.now() - lastNotice < 100) return
        lastNotice = Date.now()
        set({ state: 'downloading', received, total })
      })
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
