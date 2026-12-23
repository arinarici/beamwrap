import type { DistanceField } from '../../../shared/mask'
import type { Relief } from '../../../shared/relief'
import type { Shader } from '../../../shared/shader'
import { currentScene, distanceField, dragPoint, set, useStore } from '../store'
import type { Photo } from './photo'

/** Keeps the projector window in step, sending pixels only when they change. */
export function connectOutput(onKey: (key: string, shift: boolean) => boolean): () => void {
  let photo: Photo | null | undefined
  let masks = new Map<string, DistanceField>()
  let images = new Map<string, Photo>()
  let shaders: Record<string, Shader> = {}
  let reliefs = new Map<string, Relief>()
  let live = false
  let frame = 0

  const push = (): void => {
    frame = 0
    const state = useStore.getState()
    if (!live) return
    if (state.doc.photo !== photo) {
      photo = state.doc.photo
      window.api.sendToOutput({ type: 'photo', data: photo?.data ?? null })
    }
    const next = new Map<string, DistanceField>()
    for (const m of state.doc.masks) {
      const field = distanceField(m.layers)
      next.set(m.id, field)
      if (masks.get(m.id) !== field) window.api.sendToOutput({ type: 'mask', id: m.id, field })
    }
    masks = next
    const pictures = new Map(Object.entries(state.doc.images))
    for (const [id, image] of pictures)
      if (images.get(id) !== image) window.api.sendToOutput({ type: 'image', id, data: image.data })
    images = pictures
    for (const [id, shader] of Object.entries(state.doc.shaders))
      if (shaders[id] !== shader) window.api.sendToOutput({ type: 'shader', id, shader })
    shaders = state.doc.shaders
    for (const [id, relief] of state.reliefs)
      if (reliefs.get(id) !== relief) window.api.sendToOutput({ type: 'relief', id, relief })
    reliefs = state.reliefs
    window.api.sendToOutput({ type: 'scene', scene: currentScene(state) })
  }
  const schedule = (): void => {
    if (live) frame ||= requestAnimationFrame(push)
  }

  const offStore = useStore.subscribe((s) => {
    if (!s.output.open) live = false
    schedule()
  })
  const offMessages = window.api.onFromOutput((m) => {
    if (m.type === 'ready') {
      photo = undefined
      masks = new Map()
      images = new Map()
      shaders = {}
      reliefs = new Map()
      live = true
      schedule()
    } else if (m.type === 'select') set({ selected: m.id })
    else if (m.type === 'move') dragPoint(m.id, { x: m.x, y: m.y }, m.phase)
    else onKey(m.key, m.shift)
  })
  return () => {
    cancelAnimationFrame(frame)
    offStore()
    offMessages()
  }
}
