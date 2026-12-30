import { useEffect, useRef, useState } from 'react'
import { isGame, isPicture, runsOf } from '../../../shared/content'
import type { Content, Place } from '../../../shared/content'
import type { Pt } from '../../../shared/geometry'
import type { DistanceField } from '../../../shared/mask'
import { allowedStep, boxCorners, boxPoint, inBox, movedPlace, placeOf, resizedPlace, stretchedPlace, turnedBy, withPlace, zoomedPlace } from '../../../shared/place'
import type { Box } from '../../../shared/place'
import type { Size } from '../../../shared/surface'
import type { Scene } from '../../../shared/types'
import { videoInfo } from '../lib/media'
import { boxOutline, itemBox, maskSpace, pickAt } from '../lib/pictures'
import type { MaskSpace } from '../lib/pictures'
import { endDrag, findItem, pickItem, pickMask, placeItem, turnItem, useStore } from '../store'
import { TurnHandle } from './TurnHandle'

const REACH = 16
const HANDLE = 6
/** Distance from the picture to the handle that turns it, and what that handle keeps from the preview's edge. */
const STALK = 30
const MARGIN = 16

interface Target {
  content: Content
  place: Place
  box: Box
  space: MaskSpace
}

interface Drag extends Target {
  id: string
  from: Pt
  grip: 'move' | 'turn' | number
  /** Pointer position at the start, and whether it has moved enough to count. */
  x: number
  y: number
  moving: boolean
  /** Where the pointer is now. */
  to: Pt
}

/** Where to put the handle that turns a picture: above it, or as far that way as the preview goes. */
function turnHandle(centre: Pt, top: Pt, size: Size): Pt {
  const length = Math.hypot(top.x - centre.x, top.y - centre.y) || 1
  const x = (top.x - centre.x) / length
  const y = (top.y - centre.y) / length
  const room = (at: number, step: number, end: number): number =>
    step > 0 ? (end - MARGIN - at) / step : step < 0 ? (MARGIN - at) / step : Infinity
  const reach = Math.max(Math.min(length + STALK, room(centre.x, x, size.width), room(centre.y, y, size.height)), STALK)
  return { x: centre.x + x * reach, y: centre.y + y * reach }
}

/** Click a picture or text on the preview to pick it, drag it to move it, the round handle to turn it. Pictures and games have corners to resize them. */
export function PictureOverlay({ size, scene, fields }: {
  size: Size
  scene: Scene
  fields: Map<string, DistanceField>
}): React.JSX.Element {
  const { doc, itemId } = useStore()
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [, setSeen] = useState(0)
  /** The mask that was clicked. A group's picture is in several, and its handles belong on this one. */
  const [clicked, setClicked] = useState<string | null>(null)

  const videos = scene.masks.flatMap((m) => m.items.flatMap((i) => (i.content.kind === 'video' ? [i.content.path] : [])))
  const wanted = [...new Set(videos)].join('\n')
  useEffect(() => {
    // Their shape is needed before they can be outlined.
    for (const path of wanted ? wanted.split('\n') : [])
      videoInfo(path).then(() => setSeen((n) => n + 1), () => {})
  }, [wanted])

  const located = (id: string | null, on = clicked): Target | null => {
    const item = findItem(id)
    const masks = scene.masks.filter((m) => m.visible && m.items.some((i) => i.id === id))
    const mask = masks.find((m) => m.id === on) ?? masks[0]
    const space = item && mask ? maskSpace(scene, mask) : null
    const box = item && space && itemBox(item, space, doc.images)
    const place = item && placeOf(item.content, space?.aspect ?? 1)
    if (!item || !space || !box || !place) return null
    return { content: item.content, place, box, space }
  }
  const active = located(itemId)
  const toPixels = (p: Pt): Pt => ({ x: p.x * size.width, y: p.y * size.height })
  const onScreen = (target: Target, i: number, j: number): Pt => toPixels(target.space.toProjector(boxPoint(target.box, i, j)))
  const isResizable = !!active && (isPicture(active.content) || isGame(active.content))
  const corners = isResizable ? boxCorners(active.box).map((c) => toPixels(active.space.toProjector(c))) : []
  const centre = active && onScreen(active, 0, 0)
  const handle = active && centre && turnHandle(centre, onScreen(active, 0, -1), size)

  const pointer = (e: React.PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    const p = pointer(e)
    const px = toPixels(p)
    const isNear = (c: Pt): boolean => Math.hypot(c.x - px.x, c.y - px.y) < REACH
    const corner = corners.findIndex(isNear)
    const grip = corner >= 0 ? corner : handle && isNear(handle) ? 'turn' : 'move'
    let id = itemId
    let target = active
    if (grip === 'move') {
      const hit = pickAt(scene, fields, doc.images, p, Date.now() / 1000)
      const found = hit?.itemId ? located(hit.itemId, hit.maskId) : null
      if (hit && (found || !active || !inBox(active.box, active.space.toMask(p)))) {
        setClicked(hit.maskId)
        if (hit.itemId) pickItem(hit.itemId)
        else pickMask(hit.maskId)
        id = hit.itemId
        target = found
      }
      if (!target || !inBox(target.box, target.space.toMask(p))) return
    }
    if (!id || !target) return
    svg.current!.setPointerCapture(e.pointerId)
    const from = target.space.toMask(p)
    drag.current = { ...target, id, grip, from, to: from, x: e.clientX, y: e.clientY, moving: false }
    endDrag()
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const d = drag.current
    if (!d) return
    d.moving ||= Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3
    d.to = d.space.toMask(pointer(e))
    if (d.moving) apply(d, e.shiftKey)
  }

  const apply = (d: Drag, isStretching: boolean): void => {
    const { to } = d
    if (d.grip === 'turn') {
      if (isGame(d.content)) return turnItem(d.id, 'drag-turn', turnedBy(d.box, d.from, to))
      const place = { ...d.place, turn: turnedBy(d.box, d.from, to) || undefined }
      // Its side of the mask turns with the text. Moving it back makes it turn around its own middle.
      const isAside = d.content.kind === 'text' && d.content.side && runsOf(d.content) !== 'along'
      const box = isAside && itemBox({ content: withPlace(d.content, place) }, d.space, doc.images)
      return placeItem(d.id, 'drag-turn', box ? { ...place, x: place.x + d.box.x - box.x, y: place.y + d.box.y - box.y } : place)
    }
    const by = allowedStep(d.content, d.box.aspect, { x: to.x - d.from.x, y: to.y - d.from.y })
    const resized = isStretching && isGame(d.content) ? stretchedPlace : resizedPlace
    placeItem(d.id, 'drag-place', d.grip === 'move' ? movedPlace(d.place, d.box, by) : resized(d.place, d.box, d.grip, to))
  }

  const onPointerUp = (): void => {
    drag.current = null
    endDrag()
  }

  // Shift counts from the moment it is pressed, not from the next move.
  const onShift = useRef((_isDown: boolean): void => {})
  onShift.current = (isDown) => {
    const d = drag.current
    if (d?.moving && typeof d.grip === 'number') apply(d, isDown)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Shift') onShift.current(e.type === 'keydown')
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
  }, [])

  /** Goes from a group into the one mask under the pointer. */
  const onDoubleClick = (e: React.MouseEvent): void => {
    const r = svg.current!.getBoundingClientRect()
    const p = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
    const hit = pickAt(scene, fields, doc.images, p, Date.now() / 1000)
    if (hit && doc.groups.some((g) => g.items.some((i) => i.id === hit.itemId))) pickMask(hit.maskId)
  }

  const zoom = useRef((_by: number): void => {})
  zoom.current = (by) => {
    if (itemId && active && isResizable) placeItem(itemId, 'zoom', zoomedPlace(active.place, by))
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
      onDoubleClick={onDoubleClick}
    >
      {active && centre && handle && (
        <>
          <polygon
            className="picture-outline"
            points={boxOutline(active.box, active.space).map(toPixels).map((p) => `${p.x},${p.y}`).join(' ')}
          />
          {corners.map((c, i) => (
            <rect
              key={i}
              data-corner={i}
              className={`picture-corner ${(c.x - centre.x) * (c.y - centre.y) > 0 ? 'falling' : 'rising'}`}
              x={c.x - HANDLE}
              y={c.y - HANDLE}
              width={HANDLE * 2}
              height={HANDLE * 2}
              rx="2"
            />
          ))}
          <TurnHandle at={handle} />
        </>
      )}
    </svg>
  )
}
