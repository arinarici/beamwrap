import { useEffect, useRef, useState } from 'react'
import type { Pt } from '../../../shared/geometry'
import {
  bendEdge, corner, encloses, hitTest, insertPoint, moveAll, moveHandle, movePenPoint, toPath
} from '../../../shared/shape'
import type { Hit, PenPoint, Shape } from '../../../shared/shape'
import type { Size } from '../../../shared/surface'
import type { Mask } from '../lib/project'
import { closeDraft, curvePicked, deletePicked, set, setShapePoints, useStore } from '../store'

interface Props {
  mask: Mask | undefined
  photo: Size
  /** Screen pixels per photo pixel. */
  scale: number
}

type Drag =
  /** Placing a point; moving on pulls out its handles. */
  | { kind: 'place'; at: Pt }
  | { kind: 'edit'; hit: Hit; from: Pt; before: PenPoint[]; moved: boolean }

const ARROWS: Record<string, Pt> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }
}

/** The pen: draws outlines, and edits the ones the mask already has. */
export function ShapeEditor({ mask, photo, scale }: Props): React.JSX.Element {
  const { draft, picked } = useStore()
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [cursor, setCursor] = useState<Pt | null>(null)
  /** Edited points on their way to the store. The mask itself is redrawn once, at the end. */
  const [live, setLive] = useState<{ shapeId: string; points: PenPoint[] } | null>(null)
  const liveRef = useRef(live)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const shapes: Shape[] = (mask?.shapes ?? []).map((s) => (s.id === live?.shapeId ? { ...s, points: live.points } : s))
  const px = 1 / scale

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
      set({ draft: [], picked: null })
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
  const grab = (p: Pt): Hit | null => (draft.length ? null : hitTest(shapes, picked, p, 12 * px))

  const edited = (d: Extract<Drag, { kind: 'edit' }>, to: Pt, alt: boolean): PenPoint[] => {
    const { hit, before, from } = d
    const by = { x: to.x - from.x, y: to.y - from.y }
    if (hit.kind === 'inside') return moveAll(before, by)
    const p = before[hit.index]
    if (hit.kind === 'point') return movePenPoint(before, hit.index, onPhoto({ x: p.x + by.x, y: p.y + by.y }))
    if (hit.kind === 'edge') return bendEdge(before, hit.index, hit.t, to)
    const old = p[hit.side]!
    return moveHandle(before, hit.index, hit.side, { x: old.x + by.x, y: old.y + by.y }, alt)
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
      drag.current = { kind: 'place', at }
      return set({ draft: [...draft, corner(at)], picked: null })
    }
    const { points } = shapes.find((s) => s.id === hit.shapeId)!
    drag.current = { kind: 'edit', hit, from: p, before: points, moved: false }
    const index = hit.kind === 'point' || hit.kind === 'handle' ? hit.index : null
    set({ picked: { shapeId: hit.shapeId, index } })
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const p = locate(e)
    setCursor(p)
    const d = drag.current
    if (!d) return
    if (d.kind === 'place') {
      if (screenDistance(p, d.at) < 5) return
      const out = { x: p.x - d.at.x, y: p.y - d.at.y }
      const point: PenPoint = { ...d.at, in: { x: -out.x, y: -out.y }, out, smooth: true }
      return set({ draft: [...draft.slice(0, -1), point] })
    }
    d.moved ||= screenDistance(p, d.from) >= 3
    if (d.moved) preview({ shapeId: d.hit.shapeId, points: edited(d, p, e.altKey) })
  }

  const onPointerUp = (): void => {
    const d = drag.current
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
    const onKey = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      const arrow = ARROWS[e.key]
      if (arrow) {
        const step = e.shiftKey ? 10 : 1
        if (!nudge({ x: arrow.x * step, y: arrow.y * step })) return
      } else if (e.key === 'Escape') set(draft.length ? { draft: [] } : { tool: null })
      else if (e.key === 'Enter' && draft.length) closeDraft()
      else if (e.key === 'Backspace' || e.key === 'Delete') {
        commit()
        if (draft.length) set({ draft: draft.slice(0, -1) })
        else deletePicked()
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const placing = drag.current?.kind === 'place'
  const over = cursor && !drag.current ? grab(cursor)?.kind : undefined
  // While drawing, the next line follows the pointer.
  const rubber = draft.length && cursor && !placing ? [...draft, corner(closes(cursor) ? draft[0] : cursor)] : draft
  const pickedShape = shapes.find((s) => s.id === picked?.shapeId)
  const pickedPoint = pickedShape && picked && picked.index !== null ? pickedShape.points[picked.index] : undefined

  return (
    <svg
      ref={svg}
      className={`shape-editor${over ? ` over-${over}` : ''}${live ? ' dragging' : ''}`}
      viewBox={`0 0 ${photo.width} ${photo.height}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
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
