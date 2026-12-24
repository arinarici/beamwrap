import { surfaceOf } from '../../../shared/align'
import { rowsOf, showingAt } from '../../../shared/content'
import type { Item } from '../../../shared/content'
import type { Surface } from '../../../shared/surface'
import type { Scene } from '../../../shared/types'
import type { ContentDraw, DrawItem } from './gl'

/** The alignment being edited. */
export function activeSurface(scene: Pick<Scene, 'masks' | 'shared' | 'activeMaskId'>): Surface | null {
  return scene.masks.find((m) => m.id === scene.activeMaskId)?.own ?? scene.shared
}

/** Every item that may come up, so videos can load ahead. */
export const allItems = (scene: Scene): Item[] => scene.masks.flatMap((m) => m.items)

/** Whether the picture changes by itself. */
export function isAnimated(scene: Scene): boolean {
  return scene.mode === 'show' && scene.masks.some((m) => m.visible && m.items.length > 0)
}

/** What the projector shows at clock time `now`. The control panel's preview draws the same list. */
export function projectorItems(scene: Scene, now: number): DrawItem[] {
  const active = activeSurface(scene)
  if (!scene.shared || !active) return []
  const aligning = scene.mode === 'align'
  const items: DrawItem[] = []
  if (aligning && scene.photoOpacity > 0) items.push({ kind: 'photo', surface: active, opacity: scene.photoOpacity })
  for (const m of scene.masks) {
    const surface = surfaceOf(m, scene)
    if (!m.visible || !surface) continue
    if (!aligning && m.frame && m.items.length) {
      const { frame } = m
      for (const [i, row] of rowsOf(m.items).entries()) {
        const showing = showingAt(row, now - scene.startedAt, scene.hold)
        if (!showing) continue
        const draw = (item: Item, local: number): ContentDraw => ({
          kind: 'content', maskId: m.id, itemId: item.id, surface, grow: m.grow, feather: m.feather, frame,
          // On top of something else in the same mask, effects always are.
          content: item.content, local, seeThrough: m.through || (i > 0 && (item.content.kind === 'effect' || item.content.kind === 'shader'))
        })
        const to = draw(showing.item, showing.local)
        if (!showing.from) items.push(to)
        else {
          const from = draw(showing.from.item, showing.from.local)
          items.push({ kind: 'blend', from, to, reveal: showing.reveal, wipe: showing.item.transition === 'wipe' })
        }
      }
      continue
    }
    items.push({
      kind: 'mask',
      id: m.id,
      surface,
      color: m.color,
      grow: m.grow,
      feather: m.feather,
      fill: aligning ? 0 : 1,
      outline: aligning ? 4 : 0
    })
  }
  return items
}
