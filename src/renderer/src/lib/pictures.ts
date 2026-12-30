import { surfaceOf } from '../../../shared/align'
import { isGame, isPicture, rowsOf, showingAt } from '../../../shared/content'
import type { Item, Picture } from '../../../shared/content'
import { apply, adjugate, quadAspect, unitToQuad } from '../../../shared/geometry'
import type { Pt } from '../../../shared/geometry'
import { distanceAt } from '../../../shared/mask'
import type { DistanceField } from '../../../shared/mask'
import { boxCorners, gameBox, inBox, pictureBox, textBox } from '../../../shared/place'
import type { Box } from '../../../shared/place'
import { warper } from '../../../shared/surface'
import type { Scene, SceneMask } from '../../../shared/types'
import { layoutText, videoAspect } from './media'
import type { Doc } from './project'

/** Undefined until a video has been looked at. */
export function pictureAspect(c: Picture, images: Doc['images']): number | undefined {
  if (c.kind === 'video') return videoAspect(c.path)
  const image = images[c.imageId]
  return image && image.width / image.height
}

/** Converts between a mask's own 0..1 space and the projector's. */
export interface MaskSpace {
  toProjector(p: Pt): Pt
  toMask(p: Pt): Pt
  toPhoto(p: Pt): Pt
  aspect: number
}

export function maskSpace(scene: Scene, mask: SceneMask): MaskSpace | null {
  const surface = surfaceOf(mask, scene)
  if (!surface || !mask.frame) return null
  const warp = warper(surface)
  const toPhoto = unitToQuad(mask.frame)
  const fromPhoto = adjugate(toPhoto)
  return {
    toProjector: (p) => warp.point(apply(toPhoto, p)),
    toMask: (p) => apply(fromPhoto, warp.back(p)),
    toPhoto: warp.back,
    aspect: quadAspect(mask.frame)
  }
}

/** Null for what always fills its mask, such as most effects. */
export function itemBox({ content }: Pick<Item, 'content'>, space: MaskSpace, images: Doc['images']): Box | null {
  if (content.kind === 'text') {
    const { width, height } = layoutText(content, space.aspect)
    return textBox(content, width, height, space.aspect)
  }
  if (isGame(content)) return gameBox(content, space.aspect)
  const aspect = isPicture(content) && pictureAspect(content, images)
  return aspect ? pictureBox(content.fit, content.place, space.aspect, aspect) : null
}

/** The box's outline on the projector. Its sides are curved when the surface is bent. */
export function boxOutline(box: Box, space: MaskSpace): Pt[] {
  const corners = boxCorners(box)
  const steps = 8
  return corners.flatMap((a, i) => {
    const b = corners[(i + 1) % 4]
    return Array.from({ length: steps }, (_, k) =>
      space.toProjector({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps })
    )
  })
}

/** What is showing at a point of the projector: the topmost picture, text or game there, or else the mask's bottom item. */
export function pickAt(
  scene: Scene, fields: Map<string, DistanceField>, images: Doc['images'], p: Pt, now: number
): { maskId: string; itemId: string | null } | null {
  for (const mask of scene.masks.toReversed()) {
    const space = mask.visible ? maskSpace(scene, mask) : null
    const field = fields.get(mask.id)
    if (!space || !field) continue
    const at = space.toPhoto(p)
    if (distanceAt(field, Math.floor(at.x), Math.floor(at.y)) > mask.grow) continue
    const showing = rowsOf(mask.items).map((row) => showingAt(row, now - scene.startedAt, scene.hold)!.item)
    const local = space.toMask(p)
    const picture = showing.toReversed().find((i) => {
      const box = itemBox(i, space, images)
      return box && inBox(box, local)
    })
    const below = showing.find((i) => !isPicture(i.content))
    return { maskId: mask.id, itemId: (picture ?? below)?.id ?? null }
  }
  return null
}
