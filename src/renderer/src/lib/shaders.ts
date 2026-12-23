import { ownContent } from '../../../shared/content'
import { MAX_CODE, isShader, readShader } from '../../../shared/shader'
import type { Param, Shader, ShaderError, ShaderSource } from '../../../shared/shader'
import { set, useStore } from '../store'
import { t } from '../strings'
import { SceneRenderer } from './gl'

export interface Check {
  source: ShaderSource
  fixed: string[]
  errors: ShaderError[]
  /** Pictures a second it would manage across a whole 1080p projector. */
  rate: number
}

let bench: SceneRenderer | null = null

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Compiles code the way the projector would. */
async function faults(shader: Shader): Promise<ShaderError[]> {
  if (!bench || bench.isLost) bench = new SceneRenderer(document.createElement('canvas'))
  bench.setShaders({ [shader.id]: shader })
  for (;;) {
    const errors = bench.faults(shader.id)
    if (errors) return errors
    await wait(15)
  }
}

/** Milliseconds for one full picture, found with small ones first so that a very slow shader cannot freeze the Mac. */
function fullPicture(shader: Shader): number {
  const content = ownContent(shader)
  const draw = (width: number, height: number): number => {
    const tile = { x: 0, y: 0, width, height, id: 'bench', content }
    const once = (): number => bench!.time(() => bench!.drawTiles({ width, height }, [tile], 1, '#000000'))
    const first = once()
    return first > 1500 ? first : Math.min(once(), once())
  }
  let full = 0
  for (const height of [9, 27, 90, 360, 1080]) {
    const ms = draw((height * 16) / 9, height)
    full = ms * (1080 / height) ** 2
    if (ms > 30) break
  }
  return full
}

/** Null when there is no shader in the text. */
export async function checkShader(code: string): Promise<Check | null> {
  const id = 'bench'
  const attempt = (fixed: string[]): Shader => ({ id, name: '', code, fixed })
  if (code.length > MAX_CODE) return null
  const source = readShader(code)
  if (!source) return null
  let shader = attempt([])
  let errors = await faults(shader)
  const numbers = source.params.map((p) => p.key)
  if (errors.length && numbers.length) {
    // Some numbers have to stay numbers. Find out which, if that is the trouble at all.
    const without = await faults(attempt(numbers))
    if (without.length) errors = without
    else {
      const fixed: string[] = []
      for (const name of numbers) {
        const others = numbers.filter((n) => n !== name)
        if ((await faults(attempt(others))).length) fixed.push(name)
      }
      shader = attempt(fixed)
      errors = await faults(shader)
      if (errors.length) {
        shader = attempt(numbers)
        errors = await faults(shader)
      }
    }
  }
  const rate = errors.length ? 0 : 1000 / Math.max(fullPicture(shader), 0.1)
  // The graphics driver gave up on it.
  const lost = bench!.isLost
  if (lost) bench = null
  return { source: readShader(code, shader.fixed)!, fixed: shader.fixed, errors, rate: lost ? 0 : rate }
}

/** What a control of its own is called next to the ones every effect has. */
export const paramLabel = ({ label }: Param): string =>
  [t.content.color, t.content.speed, t.content.intensity, t.content.size].some((l) => l.toLowerCase() === label.toLowerCase()) ? t.shader.second(label) : label

/** A name that no other effect has. */
export function freeName(name: string): string {
  const taken = new Set(useStore.getState().shaders.map((s) => s.name))
  for (let n = 1; ; n++) {
    const next = n === 1 ? name : `${name} ${n}`
    if (!taken.has(next)) return next
  }
}

// ---- The effects kept for every project ----

let saving = Promise.resolve()

function keep(shaders: Shader[]): void {
  set({ shaders })
  saving = saving.then(() => window.api.saveShaders(JSON.stringify(shaders))).catch(() => set({ error: t.errors.effects }))
}

export async function loadShaders(): Promise<void> {
  try {
    const saved = JSON.parse((await window.api.loadShaders()) ?? '[]') as unknown[]
    set({ shaders: saved.filter(isShader) })
  } catch (e) {
    console.warn('The effects could not be read', e)
  }
}

export function keepShader(shader: Shader): void {
  const { shaders } = useStore.getState()
  const at = shaders.findIndex((s) => s.id === shader.id)
  keep(at < 0 ? [...shaders, shader] : shaders.with(at, shader))
}

export function forgetShader(shader: Shader): void {
  const before = useStore.getState().shaders
  keep(before.filter((s) => s.id !== shader.id))
  const undo = (): void => {
    const now = useStore.getState().shaders
    if (!now.some((s) => s.id === shader.id)) keep(now.toSpliced(before.indexOf(shader), 0, shader))
  }
  const notice = { text: t.shader.deleted(shader.name), undo }
  set({ notice })
  setTimeout(() => useStore.getState().notice === notice && set({ notice: null }), 8000)
}
