import { useEffect, useRef, useState } from 'react'
import { isPicture } from '../../../shared/content'
import type { Place } from '../../../shared/content'
import type { Pt } from '../../../shared/geometry'
import { CENTRED, boxCorners, inBox, movedPlace, resizedPlace, zoomedPlace } from '../../../shared/place'
import type { Box } from '../../../shared/place'
import type { Size } from '../../../shared/surface'
import type { Scene } from '../../../shared/types'
import type { DistanceField } from '../lib/gl'
import { videoInfo } from '../lib/media'
import { boxOutline, itemBox, maskSpace, pickAt } from '../lib/pictures'
import type { MaskSpace } from '../lib/pictures'
import { endDrag, findItem, pickItem, pickMask, placePicture, useStore } from '../store'

const REACH = 16
const HANDLE = 6

interface Drag {
  id: string
  start: Place
  box: Box
  space: MaskSpace
  from: Pt
  corner: number
  /** Pointer position at the start, and whether it has moved enough to count. */
  x: number
  y: number
  moving: boolean
}

/** Click a picture on the preview to pick it, drag it to move it, drag a corner to resize it. */
export function PictureOverlay({ size, scene, fields }: {
  size: Size
  scene: Scene
  fields: Map<string, DistanceField>
}): React.JSX.Element {
  const { doc, itemId } = useStore()
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [, setSeen] = useState(0)

  const videos = scene.masks.flatMap((m) => m.items.flatMap((i) => (i.content.kind === 'video' ? [i.content.path] : [])))
  const wanted = [...new Set(videos)].join('\n')
  useEffect(() => {
    // Their shape is needed before they can be outlined.
    for (const path of wanted ? wanted.split('\n') : [])
      videoInfo(path).then(() => setSeen((n) => n + 1), () => {})
  }, [wanted])

  const located = (id: string | null): { place: Place; box: Box; space: MaskSpace } | null => {
    const item = findItem(id)
    const mask = scene.masks.find((m) => m.items.some((i) => i.id === id))
    const space = item && mask?.visible ? maskSpace(scene, mask) : null
    const box = item && space && itemBox(item, space, doc.images)
    return box && isPicture(item.content) ? { place: item.content.place ?? CENTRED, box, space } : null
  }
  const active = located(itemId)
  const toPixels = (p: Pt): Pt => ({ x: p.x * size.width, y: p.y * size.height })
  const corners = active ? boxCorners(active.box).map((c) => toPixels(active.space.toProjector(c))) : []

  const pointer = (e: React.PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    const p = pointer(e)
    const px = toPixels(p)
    const corner = corners.findIndex((c) => Math.hypot(c.x - px.x, c.y - px.y) < REACH)
    let id = itemId
    let target = active
    if (corner < 0) {
      const hit = pickAt(scene, fields, doc.images, p, Date.now() / 1000)
      const onPicture = hit?.itemId && located(hit.itemId)
      if (hit && (onPicture || !active || !inBox(active.box, active.space.toMask(p)))) {
        if (hit.itemId) pickItem(hit.itemId)
        else pickMask(hit.maskId)
        id = hit.itemId
        target = onPicture || null
      }
      if (target && !inBox(target.box, target.space.toMask(p))) return
    }
    if (!id || !target) return
    svg.current!.setPointerCapture(e.pointerId)
    const { place: start, box, space } = target
    drag.current = { id, start, box, space, from: space.toMask(p), corner, x: e.clientX, y: e.clientY, moving: false }
    endDrag()
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const d = drag.current
    if (!d) return
    d.moving ||= Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3
    if (!d.moving) return
    const to = d.space.toMask(pointer(e))
    const by = { x: to.x - d.from.x, y: to.y - d.from.y }
    const place = d.corner < 0 ? movedPlace(d.start, d.box, by) : resizedPlace(d.start, d.box, d.corner, to)
    placePicture(d.id, 'drag-place', place)
  }

  const onPointerUp = (): void => {
    drag.current = null
    endDrag()
  }

  const zoom = useRef((_by: number): void => {})
  zoom.current = (by) => {
    if (itemId && active) placePicture(itemId, 'zoom', zoomedPlace(active.place, by))
  }
  useEffect(() => {
    const el = svg.current!
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      zoom.current(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <svg
      ref={svg}
      className="picture-overlay"
      viewBox={`0 0 ${size.width || 1} ${size.height || 1}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {active && (
        <>
          <polygon
            className="picture-outline"
            points={boxOutline(active.box, active.space).map(toPixels).map((p) => `${p.x},${p.y}`).join(' ')}
          />
          {corners.map((c, i) => (
            <rect
              key={i}
              data-corner={i}
              className={`picture-corner ${i % 2 ? 'rising' : 'falling'}`}
              x={c.x - HANDLE}
              y={c.y - HANDLE}
              width={HANDLE * 2}
              height={HANDLE * 2}
              rx="2"
            />
          ))}
        </>
      )}
    </svg>
  )
}
