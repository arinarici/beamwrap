import { useMemo } from 'react'
import { leaderOf } from '../../../shared/align'
import type { GridSize, PointId } from '../../../shared/surface'
import {
  alignAlone, alignWith, currentSurface, dragPhotoPoint, goTo, pointsToMask, resetAlignment, set, setGrid, useStore
} from '../store'
import { t } from '../strings'
import { Icon } from './Icon'
import { PointsOverlay } from './PointsOverlay'
import { Popover } from './Popover'
import { NoMaskYet, ProjectorPreview } from './ProjectorPreview'
import { Slider } from './Slider'

const GRIDS: GridSize[] = [0, 4, 6]

export function AlignStep(): React.JSX.Element {
  const state = useStore()
  if (!state.doc.masks.length || !currentSurface(state)) return <NoMaskYet text={t.align.noMask} />
  return (
    <main className="workspace">
      <section className="stage-column">
        <div className="stage-title">
          <h2>{t.align.projector}</h2>
          <p className="hint">{state.mode === 'align' ? t.align.projectorHint : ''}</p>
        </div>
        <ProjectorPreview />
        <p className="hint">{t.align.nudge}</p>
      </section>
      <AlignPanel />
    </main>
  )
}

function PhotoPoints(): React.JSX.Element {
  const state = useStore()
  const photo = state.doc.photo!
  const surface = currentSurface(state)!
  const width = 296
  const height = Math.round((width * photo.height) / photo.width)
  const url = useMemo(() => URL.createObjectURL(new Blob([photo.data as BlobPart], { type: 'image/jpeg' })), [photo])
  const points = surface.src.map((p, i) => ({
    id: `c${i}` as PointId,
    at: { x: p.x / photo.width, y: p.y / photo.height }
  }))
  return (
    <div className="photo-points" style={{ width, height }}>
      <img src={url} alt="" draggable={false} />
      <PointsOverlay
        size={{ width, height }}
        scale={0.75}
        points={points}
        lines={[[...points, points[0]].map((p) => p.at)]}
        selected={null}
        onSelect={() => {}}
        onMove={(id, to, phase) =>
          dragPhotoPoint(Number(id.slice(1)), { x: to.x * photo.width, y: to.y * photo.height }, phase)
        }
      />
    </div>
  )
}

function AlignPanel(): React.JSX.Element {
  const state = useStore()
  const { doc, alignMaskId, photoOpacity } = state
  const surface = currentSurface(state)!
  const pick = (id: string | null): void => set({ alignMaskId: id, selected: null })
  return (
    <aside className="panel">
      <div className="panel-scroll">
        <h2>{t.align.photo}</h2>
        <p className="muted">{t.align.photoHint}</p>
        <PhotoPoints />
        {surface.manual && (
          <button className="wide" onClick={pointsToMask}>
            {t.align.pointsToMask}
          </button>
        )}

        <section className="group">
          <h2>{t.align.target}</h2>
          <ul className="mask-list">
            <li className={alignMaskId ? '' : 'active'}>
              <button className="mask-name" onClick={() => pick(null)}>
                {t.align.shared}
              </button>
            </li>
            {doc.masks.map((m) => {
              const leader = leaderOf(m, doc.masks)
              const moves = (leader?.id ?? null) === alignMaskId
              return (
                <li key={m.id} className={m.id === alignMaskId ? 'active' : moves ? 'along' : ''}>
                  <button className="mask-name" aria-pressed={moves} onClick={() => pick(leader?.id ?? null)}>
                    <i style={{ background: m.color }} />
                    <span>{m.name}</span>
                  </button>
                  <Popover
                    label={t.align.movesWith(m.name)}
                    className="link moves-with"
                    options={[
                      { label: t.align.withAll, icon: 'together', pressed: !leader, onPick: () => alignWith(m.id, null) },
                      ...doc.masks
                        .filter((o) => o.own && o !== m)
                        .map((o) => ({
                          label: t.align.withMask(o.name), icon: 'link' as const, pressed: leader === o,
                          onPick: () => alignWith(m.id, o.id)
                        })),
                      { label: t.align.alone, icon: 'alone', pressed: leader === m, onPick: () => alignAlone(m.id) }
                    ]}
                  >
                    <span>{!leader ? t.align.withAll : leader === m ? t.align.alone : t.align.withMask(leader.name)}</span>
                    <Icon name="more" />
                  </Popover>
                </li>
              )
            })}
          </ul>
          <p className="muted">{t.align.targetHint}</p>
        </section>

        <section className="group">
          <Slider
            label={t.align.photoOpacity}
            value={Math.round(photoOpacity * 100)}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => set({ photoOpacity: v / 100 })}
          />
          <div className="field">
            <span>{t.align.grid}</span>
            <div className="segmented">
              {GRIDS.map((g) => (
                <button key={g} aria-pressed={surface.grid === g} onClick={() => setGrid(g)}>
                  {g ? `${g}×${g}` : t.align.gridOff}
                </button>
              ))}
            </div>
            <p className="muted">{t.align.gridHint}</p>
          </div>
        </section>
        <button className="wide quiet spaced" onClick={resetAlignment}>
          {t.align.reset}
        </button>
      </div>
      <button className="big primary" onClick={() => goTo('content')}>
        {t.align.next}
      </button>
    </aside>
  )
}
