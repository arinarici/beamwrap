import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { promisify } from 'node:util'
import { app, dialog } from 'electron'
import type { BrowserWindow } from 'electron'
import type { ChosenVideo, LoadedPhoto } from '../shared/types'
import { VIDEO_EXTENSIONS } from './media'

const run = promisify(execFile)
const NATIVE = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'])
/** Chromium cannot decode these; macOS can. iPhone photos are .heic. */
const CONVERTED = new Set(['.heic', '.heif', '.tif', '.tiff'])

let projectPath: string | null = null

export async function readPhoto(path: string): Promise<LoadedPhoto> {
  const ext = extname(path).toLowerCase()
  const name = basename(path, extname(path))
  if (NATIVE.has(ext)) return { name, data: await readFile(path) }
  if (!CONVERTED.has(ext)) throw new Error('unsupported')
  const dir = await mkdtemp(join(tmpdir(), 'projection-mapper-'))
  try {
    const out = join(dir, 'photo.jpg')
    await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', path, '--out', out])
    return { name, data: await readFile(out) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function choosePhoto(win: BrowserWindow): Promise<LoadedPhoto | null> {
  const extensions = [...NATIVE, ...CONVERTED].map((e) => e.slice(1))
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Photos', extensions }]
  })
  return result.canceled ? null : readPhoto(result.filePaths[0])
}

export async function chooseVideo(win: BrowserWindow): Promise<ChosenVideo | null> {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Videos', extensions: VIDEO_EXTENSIONS }]
  })
  if (result.canceled) return null
  const path = result.filePaths[0]
  return { path, name: basename(path) }
}

export async function savePicture(win: BrowserWindow, name: string, data: Uint8Array): Promise<boolean> {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: name,
    filters: [{ name: 'Pictures', extensions: [extname(name).slice(1)] }]
  })
  if (!canceled) await writeFile(filePath, data)
  return !canceled
}

/** Writes beside the target first, so a crash never leaves half a project. */
async function writeSafely(path: string, text: string): Promise<void> {
  const partial = `${path}.tmp`
  await writeFile(partial, text)
  await rename(partial, path)
}

const FILTERS = [{ name: 'Projection Mapper project', extensions: ['pmap'] }]

export async function openProject(win: BrowserWindow): Promise<{ name: string; text: string } | null> {
  const result = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: FILTERS })
  if (result.canceled) return null
  const path = result.filePaths[0]
  const text = await readFile(path, 'utf8')
  projectPath = path
  return { name: basename(path, '.pmap'), text }
}

export async function saveProject(win: BrowserWindow, text: string, saveAs: boolean): Promise<string | null> {
  let path = projectPath
  if (!path || saveAs) {
    const result = await dialog.showSaveDialog(win, { defaultPath: path ?? 'My projection.pmap', filters: FILTERS })
    if (result.canceled) return null
    path = result.filePath
  }
  await writeSafely(path, text)
  projectPath = path
  return basename(path, '.pmap')
}

export function forgetProjectPath(): void {
  projectPath = null
}

const autosavePath = (): string => join(app.getPath('userData'), 'autosave.pmap')

export const autosave = (text: string): Promise<void> => writeSafely(autosavePath(), text)

export const loadAutosave = (): Promise<string | null> => readFile(autosavePath(), 'utf8').catch(() => null)

const shadersPath = (): string => join(app.getPath('userData'), 'effects.json')

export const saveShaders = (text: string): Promise<void> => writeSafely(shadersPath(), text)

export const loadShaders = (): Promise<string | null> => readFile(shadersPath(), 'utf8').catch(() => null)
