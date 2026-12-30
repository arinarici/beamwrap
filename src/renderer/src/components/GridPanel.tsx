import { useEffect, useMemo } from 'react'
import { surfaceOf } from '../../../shared/align'
import { insetQuad } from '../../../shared/geometry'
import type { Pt } from '../../../shared/geometry'
import { warper } from '../../../shared/surface'
import type { Size } from '../../../shared/surface'
import { trace } from '../../../shared/trace'
import type { Scene } from '../../../shared/types'
import { MAX_CELLS, MAX_GAP, MAX_LINES, cellsOf, distanceField, makeGrid, pickMask, set, useStore } from '../store'
import type { Grid } from '../store'
import { t } from '../strings'
import { Choice } from './Choice'
import { Icon } from './Icon'
import { Slider } from './Slider'

const close = (): void => {
  const { grid } = useStore.getState()
  if (grid) pickMask(grid.maskId)
}

/** Sets up a grid that cuts a mask into many. The preview shows it before anything is cut. */
export function GridPanel({ grid }: { grid: Grid }): React.JSX.Element {
  const mask = useStore((s) => s.doc.masks.find((m) => m.id === grid.maskId))!
  const count = cellsOf(mask, grid).length
  const edit = (patch: Partial<Grid>): void => set({ grid: { ...grid, ...patch } })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <section className="group">
      <h2>{t.grid.title(mask.name)}</h2>
      <p className="muted">{t.grid.intro}</p>
      <Slider label={t.grid.columns} value={grid.columns} min={1} max={MAX_LINES} unit="" onChange={(columns) => edit({ columns })} />
      <Slider label={t.grid.rows} value={grid.rows} min={1} max={MAX_LINES} unit="" onChange={(rows) => edit({ rows })} />
      <Slider label={t.grid.gap} value={grid.gap} min={0} max={MAX_GAP} unit="%" onChange={(gap) => edit({ gap })} />
      <Choice<'straight' | 'bricks'>
        label={t.grid.order}
        options={['straight', 'bricks']}
        names={t.grid.orders}
        value={grid.bricks ? 'bricks' : 'straight'}
        onChange={(v) => edit({ bricks: v === 'bricks' })}
      />
      {count > MAX_CELLS && <p className="muted" role="status">{t.grid.tooMany(count, MAX_CELLS)}</p>}
      <button className="wide primary" disabled={count < 2 || count > MAX_CELLS} onClick={makeGrid}>
        <Icon name="cells" />
        {t.grid.make(count)}
      </button>
      <button className="wide quiet" onClick={close}>
        {t.content.cancel}
      </button>
    </section>
  )
}

/** Points per side, so that the lines follow a bent surface. */
const STEPS = 4

/** The grid as it would be cut, on the preview only. */
export function GridOverlay({ size, scene, grid }: { size: Size; scene: Scene; grid: Grid }): React.JSX.Element | null {
  const mask = useStore((s) => s.doc.masks.find((m) => m.id === grid.maskId))
  const cells = mask ? cellsOf(mask, grid) : []
  // The gap takes something off the mask's own edge as well.
  const grow = mask && cells.length ? Math.min(mask.grow, -Math.min(...cells.map((c) => c.by))) : 0
  const edge = useMemo(() => (mask ? trace(distanceField(mask.layers), grow) : []), [mask, grow])
  const shown = scene.masks.find((m) => m.id === grid.maskId)
  const surface = shown && surfaceOf(shown, scene)
  if (!mask || !surface) return null
  const { point } = warper(surface)
  const path = (line: Pt[]): string =>
    `M${line.map(point).map((p) => `${(p.x * size.width).toFixed(1)} ${(p.y * size.height).toFixed(1)}`).join('L')}Z`
  const between = (a: Pt, b: Pt): Pt[] =>
    Array.from({ length: STEPS }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / STEPS, y: a.y + ((b.y - a.y) * k) / STEPS }))
  const lines = cells.map(({ quad, by }) => {
    const inner = insetQuad(quad, by)
    return path(inner.flatMap((p, i) => between(p, inner[(i + 1) % 4])))
  })
  return (
    <svg className="grid-overlay" aria-hidden="true">
      <clipPath id="grid-edge">
        <path d={edge.map(path).join('')} clipRule="evenodd" />
      </clipPath>
      <g clipPath="url(#grid-edge)">
        <path className="grid-cells" d={lines.join('')} />
      </g>
    </svg>
  )
}
