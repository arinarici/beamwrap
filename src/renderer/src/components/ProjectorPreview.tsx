import { useMemo, useRef, useState } from 'react'
import { surfaceOf } from '../../../shared/align'
import { BANDS, rangeOf } from '../../../shared/bands'
import { reachOf, surfaceLines, surfacePoints } from '../../../shared/surface'
import type { DrawItem } from '../lib/gl'
import { allItems, isAnimated, projectorItems } from '../lib/scene'
import { levelsNow } from '../lib/sound'
import { currentOwner, currentScene, currentSurface, distanceField, dragPoint, goTo, set, useStore } from '../store'
import { t } from '../strings'
import { RANGE_COLOR } from './Bands'
import { GridOverlay } from './GridPanel'
import { PictureOverlay } from './PictureOverlay'
import { PointsOverlay } from './PointsOverlay'
import { SceneCanvas } from './SceneCanvas'
import { useFit } from './useFit'
import { useZoom } from './useZoom'

/**
 * The projector's picture inside the control panel, and as much around it as the points need.
 * What is put inside stands next to the zoom, as long as there are points to move.
 */
export function ProjectorPreview({ hint, children }: { hint?: string; children?: React.ReactNode }): React.JSX.Element {
  const state = useStore()
  const { doc, mode, output, selected, step } = state
  const photo = doc.photo!
  const surface = currentSurface(state)
  const points = mode === 'align' && surface ? surfacePoints(surface) : null
  const viewport = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  /** Kept while a point is dragged, or the view would run away from under the pointer. */
  const held = useRef<ReturnType<typeof reachOf> | null>(null)
  const [, setReleased] = useState(0)
  const release = (): void => {
    held.current = null
    setReleased((n) => n + 1)
  }
  const view = held.current ?? reachOf((points ?? []).map((p) => p.at))
  const across = view.right - view.left
  const down = view.bottom - view.top
  const fit = useFit(viewport, { width: output.size.width * across, height: output.size.height * down })
  const { zoom, buttons } = useZoom(viewport, stage, 0.25, !!points)
  const size = { width: Math.floor((fit.width * zoom) / across), height: Math.floor((fit.height * zoom) / down) }
  const fields = useMemo(() => new Map(doc.masks.map((m) => [m.id, distanceField(m.layers)])), [doc.masks])
  const images = useMemo(
    () => new Map(Object.entries(doc.images).map(([id, image]) => [id, image.bitmap])),
    [doc.images]
  )
  const scene = currentScene(state)
  const grid = step === 'content' && state.grid?.maskId === currentOwner(state)?.id ? state.grid : null
  // Only here, not on the projector: for a moment, which part of the music each mask of an equalizer follows. Those
  // that take more to light up are darker…
  const tones = scene.masks.flatMap((m): DrawItem[] => {
    // A mask without a group has null there as well.
    const at = state.tones && m.group === state.tones && mode === 'show' && step === 'content' && m.visible && m.lamp && surfaceOf(m, scene)
    if (!at) return []
    const { low, high, from } = m.lamp!
    const color = high - low < 1 ? RANGE_COLOR[rangeOf(Math.floor(((low + high) / 2) * BANDS))] : '#ffffff'
    return [{ kind: 'mask', id: m.id, surface: at, color, grow: m.grow, feather: 0, fill: 1, light: 1 - 0.75 * from, outline: 0 }]
  })
  // …where the masks are, so that there is something to line content up with…
  const outlines = scene.masks.flatMap((m): DrawItem[] => {
    const at = state.outlines && mode === 'show' && step === 'content' && m.visible && surfaceOf(m, scene)
    return at ? [{ kind: 'mask', id: m.id, surface: at, color: m.color, grow: m.grow, feather: 0, fill: 0, outline: 4 }] : []
  })
  // …and the masks that are pointed at in the list.
  const marks = scene.masks.flatMap((m): DrawItem[] => {
    const at = state.pointed.includes(m.id) && surfaceOf(m, scene)
    return at ? [{ kind: 'mask', id: m.id, surface: at, color: '#ffffff', grow: m.grow, feather: 0, fill: 0.3, outline: 4 }] : []
  })
  return (
    <>
      <div className="fit-frame">
        <div className="viewport" ref={viewport}>
          <div
            className="projector-stage"
            ref={stage}
            style={{ width: size.width * across, height: size.height * down }}
            onLostPointerCapture={() => held.current && release()}
          >
            <div className="projector" style={{ ...size, left: -view.left * size.width, top: -view.top * size.height }}>
              <SceneCanvas
                size={output.size}
                photoSize={photo}
                photo={photo.bitmap}
                fields={fields}
                images={images}
                shaders={doc.shaders}
                reliefs={state.reliefs}
                upcoming={allItems(scene)}
                items={(now) => [...projectorItems(scene, now, levelsNow()), ...tones, ...outlines, ...marks]}
                animated={isAnimated(scene)}
              />
              {mode === 'show' && step === 'content' && !grid && <PictureOverlay size={size} scene={scene} fields={fields} />}
              {grid && <GridOverlay size={size} scene={scene} grid={grid} />}
              {points && surface && (
                <PointsOverlay
                  size={size}
                  points={points}
                  lines={surfaceLines(surface)}
                  selected={selected}
                  onSelect={(id) => set({ selected: id })}
                  onMove={(id, to, phase) => {
                    if (phase === 'end') release()
                    else held.current ??= view
                    dragPoint(id, to, phase)
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
      {/* Not on the picture: a point could lie under the buttons. */}
      {(hint || buttons) && (
        <div className="hint-row">
          <p className="hint">{hint}</p>
          {points && children}
          {buttons}
        </div>
      )}
    </>
  )
}

export function NoMaskYet({ text }: { text: string }): React.JSX.Element {
  return (
    <main className="photo-step">
      <div className="drop-zone">
        <h1>{text}</h1>
        <div className="row">
          <button className="big primary" onClick={() => goTo('mask')}>
            {t.align.backToMask}
          </button>
        </div>
      </div>
    </main>
  )
}
