import type { Surface } from '../../../shared/surface'
import type { Scene } from '../../../shared/types'
import type { DrawItem } from './gl'

/** The alignment being edited. */
export function activeSurface(scene: Pick<Scene, 'masks' | 'shared' | 'activeMaskId'>): Surface | null {
  return scene.masks.find((m) => m.id === scene.activeMaskId)?.own ?? scene.shared
}

/** What the projector shows. The control panel's preview draws the same list. */
export function projectorItems(scene: Scene): DrawItem[] {
  const active = activeSurface(scene)
  if (!scene.shared || !active) return []
  const aligning = scene.mode === 'align'
  const items: DrawItem[] = []
  if (aligning && scene.photoOpacity > 0) items.push({ kind: 'photo', surface: active, opacity: scene.photoOpacity })
  for (const m of scene.masks) {
    if (!m.visible) continue
    items.push({
      kind: 'mask',
      id: m.id,
      surface: m.own ?? scene.shared,
      color: m.color,
      grow: m.grow,
      feather: m.feather,
      fill: aligning ? 0 : 1,
      outline: aligning ? 4 : 0
    })
  }
  return items
}
