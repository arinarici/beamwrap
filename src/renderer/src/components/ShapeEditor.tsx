import { useEffect, useRef, useState } from 'react'
import type { Pt } from '../../../shared/geometry'
import {
  bendEdge, boundsOf, circle, corner, encloses, frameAround, hitTest, insertPoint, middleOf, moveAll, moveHandle, movePenPoint,
  pullBox, rectangle, resizeAll, stretchAll, toPath, turnAll, turnBetween
} from '../../../shared/shape'
import type { Box, Hit, PenPoint, Shape } from '../../../shared/shape'
import type { Size } from '../../../shared/surface'
import type { Mask } from '../lib/project'
import { addShape, closeDraft, curvePicked, deletePicked, set, setShapePoints, useStore } from '../store'
import { TurnHandle } from './TurnHandle'

interface Props {
  mask: Mask | undefined
  photo: Size
  /** Screen pixels per photo pixel. */
  scale: number
}

/** What resizes and turns a whole shape. */
interface Frame {
  box: Box
  /** Where the handle that turns it is. */
  turn: Pt
  middle: Pt
}

/** Parts of the frame. Corners count clockwise from the top left. */
type Grip = { kind: 'corner'; shapeId: string; index: number } | { kind: 'turn'; shapeId: string }

type Drag =
  /** Placing a point; moving on pulls out its handles. */
  | { kind: 'place'; at: Pt }
  /** Pulling open a rectangle or circle. */
  | { kind: 'box'; from: Pt; to: Pt }
  | { kind: 'edit'; hit: Hit | Grip; from: Pt; to: Pt; before: PenPoint[]; frame: Frame | null; moved: boolean }

type Keys = Pick<React.PointerEvent | KeyboardEvent, 'shiftKey' | 'altKey'>

const ARROWS: Record<string, Pt> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }
}

/** In screen pixels: from a shape to its frame, and from there to the handle that turns it. */
const GAP = 18
const STALK = 30

function frameOf(points: PenPoint[], photo: Size, px: number): Frame {
  const bounds = boundsOf(points)
  const box = frameAround(bounds, GAP * px, photo)
  const stalk = STALK * px
  const x = box.x + box.width / 2
  const below = box.y + box.height + stalk
  // Above the frame, or below it, or else inside it.
  const y = box.y - stalk >= stalk / 2 ? box.y - stalk : below <= photo.height - stalk / 2 ? below : box.y + stalk
  return { box, turn: { x, y }, middle: middleOf(bounds) }
}

/** The pen: draws outlines, and edits the ones the mask already has. */
export function ShapeEditor({ mask, photo, scale }: Props): React.JSX.Element {
  const { draft, picked, form } = useStore()
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [cursor, setCursor] = useState<Pt | null>(null)
  /** Edited points on their way to the store. The mask itself is redrawn once, at the end. */
  const [live, setLive] = useState<{
    shapeId: string
    points: PenPoint[]
    /** The frame as it was when a turn began, and how far it has turned with the shape. */
    turned?: { frame: Frame; degrees: number }
  } | null>(null)
  /** The rectangle or circle being pulled open. */
  const [pulled, setPulled] = useState<PenPoint[] | null>(null)
  const liveRef = useRef(live)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const shapes: Shape[] = (mask?.shapes ?? []).map((s) => (s.id === live?.shapeId ? { ...s, points: live.points } : s))
  const px = 1 / scale
  const pickedShape = shapes.find((s) => s.id === picked?.shapeId)
  const pickedPoint = pickedShape && picked && picked.index !== null ? pickedShape.points[picked.index] : undefined
  const frame =
    live?.turned?.frame ?? (pickedShape && picked?.index === null && !draft.length ? frameOf(pickedShape.points, photo, px) : null)

  const preview = (next: typeof live): void => {
    liveRef.current = next
    setLive(next)
  }
  const commit = (): void => {
    clearTimeout(timer.current)
    const next = liveRef.current
    if (!next) return
    preview(null)
    setShapePoints(next.shapeId, next.points)
  }

  // Leaving the tool or switching masks keeps finished edits and drops a half-drawn outline.
  useEffect(
    () => () => {
      commit()
      // The first shape makes a mask of its own and stays picked in it.
      const { tool, doc, activeMaskId, picked } = useStore.getState()
      const active = doc.masks.find((m) => m.id === activeMaskId)
      const stays = tool === 'shape' && active?.shapes.some((s) => s.id === picked?.shapeId)
      set({ draft: [], picked: stays ? picked : null })
    },
    [mask?.id]
  )

  const locate = (e: { clientX: number; clientY: number }): Pt => {
    const box = svg.current!.getBoundingClientRect()
    return {
      x: ((e.clientX - box.left) / box.width) * photo.width,
      y: ((e.clientY - box.top) / box.height) * photo.height
    }
  }
  const onPhoto = (p: Pt): Pt => ({
    x: Math.min(Math.max(p.x, 0), photo.width),
    y: Math.min(Math.max(p.y, 0), photo.height)
  })
  const screenDistance = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y) * scale
  const closes = (p: Pt): boolean => encloses(draft) && screenDistance(p, draft[0]) < 14
  const grip = (p: Pt): Grip | null => {
    if (!frame || !pickedShape) return null
    const shapeId = pickedShape.id
    if (screenDistance(p, frame.turn) < 15) return { kind: 'turn', shapeId }
    const index = rectangle(frame.box).findIndex((c) => screenDistance(p, c) < 12)
    return index < 0 ? null : { kind: 'corner', shapeId, index }
  }
  const grab = (p: Pt): Hit | Grip | null => (draft.length ? null : (grip(p) ?? hitTest(shapes, picked, p, 12 * px)))

  const edited = ({ hit, before, from, to }: Extract<Drag, { kind: 'edit' }>, { shiftKey, altKey }: Keys): PenPoint[] => {
    const by = { x: to.x - from.x, y: to.y - from.y }
    if (hit.kind === 'inside') return moveAll(before, by)
    if (hit.kind === 'turn') return turnAll(before, turnBetween(before, from, to))
    if (hit.kind === 'corner') return (shiftKey ? stretchAll : resizeAll)(before, hit.index, by, 10 * px, altKey)
    const p = before[hit.index]
    if (hit.kind === 'point') return movePenPoint(before, hit.index, onPhoto({ x: p.x + by.x, y: p.y + by.y }))
    if (hit.kind === 'edge') return bendEdge(before, hit.index, hit.t, to)
    const old = p[hit.side]!
    return moveHandle(before, hit.index, hit.side, { x: old.x + by.x, y: old.y + by.y }, altKey)
  }
  const edit = (d: Extract<Drag, { kind: 'edit' }>, keys: Keys): void => {
    const turned =
      d.hit.kind === 'turn' && d.frame ? { frame: d.frame, degrees: turnBetween(d.before, d.from, d.to) } : undefined
    preview({ shapeId: d.hit.shapeId, points: edited(d, keys), turned })
  }

  /** What a drag has drawn so far, or null while it could still be a click. */
  const pull = (d: Extract<Drag, { kind: 'box' }>, { shiftKey, altKey }: Keys): PenPoint[] | null => {
    const box = pullBox(d.from, d.to, photo, shiftKey, altKey)
    if (Math.max(box.width, box.height) * scale < 5 || Math.min(box.width, box.height) < 2) return null
    return form === 'circle' ? circle(box) : rectangle(box)
  }
  const dropPulled = (): boolean => {
    if (drag.current?.kind !== 'box') return false
    drag.current = null
    setPulled(null)
    return true
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    commit()
    const p = locate(e)
    if (closes(p)) return closeDraft()
    svg.current!.setPointerCapture(e.pointerId)
    const hit = grab(p)
    if (!hit) {
      const at = onPhoto(p)
      if (form !== 'pen') {
        drag.current = { kind: 'box', from: at, to: at }
        return set({ picked: null })
      }
      drag.current = { kind: 'place', at }
      return set({ draft: [...draft, corner(at)], picked: null })
    }
    const { points } = shapes.find((s) => s.id === hit.shapeId)!
    drag.current = { kind: 'edit', hit, from: p, to: p, before: points, frame, moved: false }
    const index = hit.kind === 'point' || hit.kind === 'handle' ? hit.index : null
    set({ picked: { shapeId: hit.shapeId, index } })
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const p = locate(e)
    setCursor(p)
    const d = drag.current
    if (!d) return
    if (d.kind === 'box') {
      d.to = p
      return setPulled(pull(d, e))
    }
    if (d.kind === 'place') {
      if (screenDistance(p, d.at) < 5) return
      const out = { x: p.x - d.at.x, y: p.y - d.at.y }
      const point: PenPoint = { ...d.at, in: { x: -out.x, y: -out.y }, out, smooth: true }
      return set({ draft: [...draft.slice(0, -1), point] })
    }
    d.to = p
    d.moved ||= screenDistance(p, d.from) >= 3
    if (d.moved) edit(d, e)
  }

  const onPointerUp = (e: React.PointerEvent): void => {
    const d = drag.current
    if (d?.kind === 'box') {
      const points = pull(d, e)
      dropPulled()
      if (points) addShape(points)
      return
    }
    drag.current = null
    if (d?.kind !== 'edit') return
    if (d.moved) commit()
    else if (d.hit.kind === 'edge') {
      setShapePoints(d.hit.shapeId, insertPoint(d.before, d.hit.index, d.hit.t))
      set({ picked: { shapeId: d.hit.shapeId, index: d.hit.index + 1 } })
    }
  }

  const nudge = (by: Pt): boolean => {
    const points = shapes.find((s) => s.id === picked?.shapeId)?.points
    if (!points || !picked) return false
    const p = picked.index === null ? null : points[picked.index]
    const moved =
      p && picked.index !== null
        ? movePenPoint(points, picked.index, onPhoto({ x: p.x + by.x, y: p.y + by.y }))
        : moveAll(points, by)
    preview({ shapeId: picked.shapeId, points: moved })
    clearTimeout(timer.current)
    timer.current = setTimeout(commit, 250)
    return true
  }

  useEffect(() => {
    // Shift and Option count from the moment they are pressed, not from the next move.
    const onModifier = (e: KeyboardEvent): void => {
      const d = drag.current
      if (e.key !== 'Shift' && e.key !== 'Alt') return
      if (d?.kind === 'box') setPulled(pull(d, e))
      else if (d?.kind === 'edit' && d.hit.kind === 'corner' && d.moved) edit(d, e)
    }
    const onKey = (e: KeyboardEvent): void => {
      onModifier(e)
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      const arrow = ARROWS[e.key]
      if (arrow) {
        const step = e.shiftKey ? 10 : 1
        if (!nudge({ x: arrow.x * step, y: arrow.y * step })) return
      } else if (e.key === 'Escape') {
        if (!dropPulled()) set(draft.length ? { draft: [] } : { tool: null })
      } else if (e.key === 'Enter' && draft.length) closeDraft()
      else if (e.key === 'Backspace' || e.key === 'Delete') {
        commit()
        if (draft.length) set({ draft: draft.slice(0, -1) })
        else deletePicked()
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onModifier)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onModifier)
    }
  })

  const placing = drag.current?.kind === 'place'
  const under = cursor && !drag.current ? grab(cursor) : null
  const over = under?.kind === 'corner' ? (under.index % 2 ? 'rising' : 'falling') : under?.kind
  // While drawing, the next line follows the pointer.
  const rubber = draft.length && cursor && !placing ? [...draft, corner(closes(cursor) ? draft[0] : cursor)] : draft

  return (
    <svg
      ref={svg}
      className={`shape-editor${over ? ` over-${over}` : ''}${live ? ' dragging' : ''}`}
      viewBox={`0 0 ${photo.width} ${photo.height}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => dropPulled() || onPointerUp(e)}
      onPointerLeave={() => setCursor(null)}
      onDoubleClick={(e) => {
        const hit = grab(locate(e))
        if (hit?.kind !== 'point') return
        const p = shapes.find((s) => s.id === hit.shapeId)!.points[hit.index]
        set({ picked: { shapeId: hit.shapeId, index: hit.index } })
        curvePicked(!(p.in || p.out))
      }}
    >
      {shapes.map((s) => (
        <path key={s.id} className={`shape-line${s.id === live?.shapeId ? ' moving' : ''}`} d={toPath(s.points, true)} />
      ))}
      {!draft.length &&
        shapes.flatMap((s) =>
          s.points.map((p, i) => (
            <circle
              key={`${s.id}:${i}`}
              data-vertex={i}
              className={`vertex${p === pickedPoint ? ' picked' : ''}`}
              cx={p.x}
              cy={p.y}
              r={7 * px}
            />
          ))
        )}
      {frame && (
        <g transform={live?.turned && `rotate(${live.turned.degrees} ${frame.middle.x} ${frame.middle.y})`}>
          <rect className="shape-frame" {...frame.box} />
          {rectangle(frame.box).map((c, i) => (
            <rect key={i} data-corner={i} className="picture-corner" x={c.x - 6 * px} y={c.y - 6 * px} width={12 * px} height={12 * px} rx={2 * px} />
          ))}
          <TurnHandle at={frame.turn} scale={px} />
        </g>
      )}
      {pulled && <path className="shape-line draft" d={toPath(pulled, true)} />}
      {pickedPoint && <Handles point={pickedPoint} px={px} />}
      {draft.length > 0 && (
        <>
          <path className="shape-line draft" d={toPath(rubber, false)} />
          {placing && <Handles point={draft.at(-1)!} px={px} />}
          {draft.map((p, i) => (
            <circle key={i} className={i ? 'vertex' : 'vertex first'} cx={p.x} cy={p.y} r={(i ? 6 : 9) * px} />
          ))}
        </>
      )}
    </svg>
  )
}

function Handles({ point, px }: { point: PenPoint; px: number }): React.JSX.Element {
  return (
    <>
      {([point.in, point.out] as const).map(
        (h, i) =>
          h && (
            <g key={i}>
              <line className="handle-line" x1={point.x} y1={point.y} x2={point.x + h.x} y2={point.y + h.y} />
              <circle className="handle" cx={point.x + h.x} cy={point.y + h.y} r={5.5 * px} />
            </g>
          )
      )}
    </>
  )
}
