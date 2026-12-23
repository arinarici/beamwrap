import { useMemo, useRef } from 'react'
import { surfaceOf } from '../../../shared/align'
import { surfaceLines, surfacePoints } from '../../../shared/surface'
import type { DrawItem } from '../lib/gl'
import { allItems, isAnimated, projectorItems } from '../lib/scene'
import { currentScene, currentSurface, distanceField, dragPoint, goTo, set, useStore } from '../store'
import { t } from '../strings'
import { PictureOverlay } from './PictureOverlay'
import { PointsOverlay } from './PointsOverlay'
import { SceneCanvas } from './SceneCanvas'
import { useFit } from './useFit'

/** The projector's picture inside the control panel. */
export function ProjectorPreview(): React.JSX.Element {
  const state = useStore()
  const { doc, mode, output, selected, step } = state
  const photo = doc.photo!
  const surface = currentSurface(state)
  const frame = useRef<HTMLDivElement>(null)
  const fit = useFit(frame, output.size)
  const fields = useMemo(() => new Map(doc.masks.map((m) => [m.id, distanceField(m.layers)])), [doc.masks])
  const images = useMemo(
    () => new Map(Object.entries(doc.images).map(([id, image]) => [id, image.bitmap])),
    [doc.images]
  )
  const scene = currentScene(state)
  /** Marks the masks that are pointed at in the list. Only here, not on the projector. */
  const marks = scene.masks.flatMap((m): DrawItem[] => {
    const at = state.pointed.includes(m.id) && surfaceOf(m, scene)
    return at ? [{ kind: 'mask', id: m.id, surface: at, color: '#ffffff', grow: m.grow, feather: 0, fill: 0.3, outline: 4 }] : []
  })
  return (
    <div className="fit-frame" ref={frame}>
      <div className="projector" style={fit}>
        <SceneCanvas
          size={output.size}
          photoSize={photo}
          photo={photo.bitmap}
          fields={fields}
          images={images}
          shaders={doc.shaders}
          reliefs={state.reliefs}
          upcoming={allItems(scene)}
          items={(now) => [...projectorItems(scene, now), ...marks]}
          animated={isAnimated(scene)}
        />
        {mode === 'show' && step === 'content' && <PictureOverlay size={fit} scene={scene} fields={fields} />}
        {mode === 'align' && surface && (
          <PointsOverlay
            size={fit}
            points={surfacePoints(surface)}
            lines={surfaceLines(surface)}
            selected={selected}
            onSelect={(id) => set({ selected: id })}
            onMove={dragPoint}
          />
        )}
      </div>
    </div>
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
