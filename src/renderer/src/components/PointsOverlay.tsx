import { useRef } from 'react'
import type { Pt } from '../../../shared/geometry'
import type { PointId, Size } from '../../../shared/surface'
import type { DragPhase } from '../../../shared/types'

export const POINT_COLORS = ['#ff5c5c', '#ffc93d', '#4fe08a', '#4db8ff']

interface Props {
  /** Size of the overlay on screen, in CSS pixels. */
  size: Size
  /** Positions are 0..1 across the overlay. */
  points: { id: PointId; at: Pt }[]
  lines: Pt[][]
  selected: PointId | null
  scale?: number
  onSelect: (id: PointId | null) => void
  onMove: (id: PointId, to: Pt, phase: DragPhase) => void
}

export function PointsOverlay(props: Props): React.JSX.Element {
  const { size, points, lines, selected, scale = 1, onSelect, onMove } = props
  const svg = useRef<SVGSVGElement>(null)
  /** Distance from the pointer to the point's centre, so grabbing never makes it jump. */
  const drag = useRef<{ id: PointId; dx: number; dy: number } | null>(null)

  const locate = (e: React.PointerEvent): Pt => {
    const box = svg.current!.getBoundingClientRect()
    return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }
  }

  const corners = points.filter((p) => p.id[0] === 'c')
  const middle = {
    x: corners.reduce((sum, p) => sum + p.at.x, 0) / corners.length,
    y: corners.reduce((sum, p) => sum + p.at.y, 0) / corners.length
  }

  return (
    <svg
      ref={svg}
      className="points"
      width={size.width}
      height={size.height}
      onPointerDown={() => onSelect(null)}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const p = locate(e)
        onMove(d.id, { x: p.x + d.dx, y: p.y + d.dy }, 'move')
      }}
      onPointerUp={(e) => {
        const d = drag.current
        if (!d) return
        drag.current = null
        const p = locate(e)
        onMove(d.id, { x: p.x + d.dx, y: p.y + d.dy }, 'end')
      }}
      onLostPointerCapture={() => (drag.current = null)}
    >
      {lines.map((line, i) => (
        <polyline
          key={i}
          className="points-line"
          strokeWidth={1.5 * scale}
          points={line.map((p) => `${p.x * size.width},${p.y * size.height}`).join(' ')}
        />
      ))}
      {points.map(({ id, at }) => {
        const corner = id[0] === 'c' ? Number(id.slice(1)) : -1
        const r = (corner >= 0 ? 12 : 6) * scale
        // Numbers sit towards the middle: the exact spot stays visible, and a
        // point at the edge of the projector keeps its number.
        const dx = (middle.x - at.x) * size.width
        const dy = (middle.y - at.y) * size.height
        const reach = (r + 15 * scale) / (Math.hypot(dx, dy) || 1)
        return (
          <g
            key={id}
            data-point={id}
            className={`point${id === selected ? ' selected' : ''}`}
            transform={`translate(${at.x * size.width} ${at.y * size.height})`}
            onPointerDown={(e) => {
              e.stopPropagation()
              // Arrow keys belong to the point now, not to a slider used earlier.
              if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
              const p = locate(e)
              drag.current = { id, dx: at.x - p.x, dy: at.y - p.y }
              svg.current!.setPointerCapture(e.pointerId)
              onSelect(id)
            }}
          >
            <circle r={Math.max(r + 8, 15)} className="point-hit" />
            {id === selected && <circle r={r + 5 * scale} className="point-ring" strokeWidth={2.5 * scale} />}
            <circle
              r={r}
              className={corner >= 0 ? 'point-corner' : 'point-dot'}
              strokeWidth={2.5 * scale}
              style={corner >= 0 ? { stroke: POINT_COLORS[corner] } : undefined}
            />
            {corner >= 0 && (
              <>
                <path
                  className="point-cross"
                  d={`M${-r} 0H${r}M0 ${-r}V${r}`}
                  stroke={POINT_COLORS[corner]}
                  strokeWidth={1.2 * scale}
                />
                <g transform={`translate(${dx * reach} ${dy * reach})`}>
                  <circle r={10 * scale} fill={POINT_COLORS[corner]} />
                  <text className="point-label" fontSize={14 * scale} dy="0.36em">
                    {corner + 1}
                  </text>
                </g>
              </>
            )}
          </g>
        )
      })}
    </svg>
  )
}
