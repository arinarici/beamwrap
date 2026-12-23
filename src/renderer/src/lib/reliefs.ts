import { usesRelief } from '../../../shared/content'
import { shownItems } from '../../../shared/group'
import type { MaskLayers } from '../../../shared/mask'
import type { Relief } from '../../../shared/relief'
import { distanceField, set, useStore } from '../store'
import { t } from '../strings'
import { readRelief } from './depth'
import type { Photo } from './photo'
import type { Mask } from './project'

interface Source {
  photo: Photo
  layers: MaskLayers
  grow: number
}

/** Reads the shape of every mask whose effects need it, one at a time, and again when the mask changes. */
export function connectReliefs(): () => void {
  /** What each relief was read from. Also remembers failures, so that they are not tried over and over. */
  const sources = new Map<string, Source>()
  let running = false
  let stopped = false
  let timer = 0

  const isCurrent = (m: Mask, photo: Photo): boolean => {
    const s = sources.get(m.id)
    return s?.photo === photo && s.layers === m.layers && s.grow === m.grow
  }

  const step = async (): Promise<void> => {
    const { doc, models, reliefs } = useStore.getState()
    const { photo } = doc
    if (running || stopped || !photo || models.depth.state !== 'ready') return
    const kept = [...reliefs].filter(([id]) => sources.get(id)?.photo === photo)
    if (kept.length < reliefs.size) set({ reliefs: new Map(kept) })
    const mask = doc.masks.find((m) => shownItems(m, doc).some((i) => usesRelief(i.content)) && !isCurrent(m, photo))
    if (!mask) return
    running = true
    set({ reading: mask.id })
    const source = { photo, layers: mask.layers, grow: mask.grow }
    let relief: Relief | null = null
    try {
      relief = await readRelief(photo, distanceField(mask.layers), mask.grow)
    } catch {
      set({ error: t.errors.depth })
    }
    running = false
    sources.set(mask.id, source)
    set({ reading: null })
    if (relief && useStore.getState().doc.photo === photo)
      set({ reliefs: new Map(useStore.getState().reliefs).set(mask.id, relief) })
    void step()
  }

  const off = useStore.subscribe((s, old) => {
    if (s.doc === old.doc && s.models === old.models) return
    clearTimeout(timer)
    // A slider or brush in motion changes the mask many times a second.
    timer = window.setTimeout(() => void step(), 150)
  })
  return () => {
    stopped = true
    clearTimeout(timer)
    off()
  }
}
