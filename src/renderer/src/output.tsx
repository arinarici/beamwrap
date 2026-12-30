import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { DistanceField } from '../../shared/mask'
import type { Relief } from '../../shared/relief'
import type { Shader } from '../../shared/shader'
import { surfaceLines, surfacePoints } from '../../shared/surface'
import type { Size } from '../../shared/surface'
import type { Scene } from '../../shared/types'
import { PointsOverlay } from './components/PointsOverlay'
import { SceneCanvas } from './components/SceneCanvas'
import { decodeImage } from './lib/photo'
import { activeSurface, allItems, isAnimated, projectorItems } from './lib/scene'
import './style.css'

const viewSize = (): Size => ({ width: window.innerWidth, height: window.innerHeight })

function Output(): React.JSX.Element {
  const [scene, setScene] = useState<Scene | null>(null)
  const [photo, setPhoto] = useState<ImageBitmap | null>(null)
  const [fields, setFields] = useState(new Map<string, DistanceField>())
  const [images, setImages] = useState(new Map<string, ImageBitmap>())
  const [shaders, setShaders] = useState<Record<string, Shader>>({})
  const [reliefs, setReliefs] = useState(new Map<string, Relief>())
  const [size, setSize] = useState(viewSize)
  /** Changes with every picture, so it goes past React. */
  const levels = useRef<number[] | null>(null)

  useEffect(() => {
    let latest = 0
    const off = window.api.onToOutput((m) => {
      if (m.type === 'sound') levels.current = m.levels
      else if (m.type === 'scene') setScene(m.scene)
      else if (m.type === 'image')
        void decodeImage(m.data).then((b) => setImages((i) => new Map(i).set(m.id, b)))
      else if (m.type === 'shader') setShaders((s) => ({ ...s, [m.id]: m.shader }))
      else if (m.type === 'relief') setReliefs((r) => new Map(r).set(m.id, m.relief))
      else if (m.type === 'mask') setFields((f) => new Map(f).set(m.id, m.field))
      else {
        const mine = ++latest
        setPhoto(null)
        setFields(new Map())
        setReliefs(new Map())
        if (m.data)
          void createImageBitmap(new Blob([m.data as BlobPart])).then((b) => mine === latest && setPhoto(b))
      }
    })
    const onResize = (): void => setSize(viewSize())
    const onKey = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') void window.api.closeOutput()
      else window.api.sendToControl({ type: 'key', key: e.key, shift: e.shiftKey })
      e.preventDefault()
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    window.api.sendToControl({ type: 'ready' })
    return () => {
      off()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  if (!scene?.photo) return <></>
  const surface = activeSurface(scene)
  const aligning = scene.mode === 'align'
  const dpr = window.devicePixelRatio
  return (
    <div className={aligning ? 'output-view' : 'output-view show'}>
      <SceneCanvas
        size={{ width: Math.round(size.width * dpr), height: Math.round(size.height * dpr) }}
        photoSize={scene.photo}
        photo={photo}
        fields={fields}
        images={images}
        shaders={shaders}
        reliefs={reliefs}
        upcoming={allItems(scene)}
        items={(now) => projectorItems(scene, now, levels.current)}
        animated={isAnimated(scene)}
      />
      {aligning && surface && scene.masks.length > 0 && (
        <PointsOverlay
          size={size}
          scale={1.4}
          points={surfacePoints(surface)}
          lines={surfaceLines(surface)}
          selected={scene.selected}
          onSelect={(id) => window.api.sendToControl({ type: 'select', id })}
          onMove={(id, to, phase) => window.api.sendToControl({ type: 'move', id, ...to, phase })}
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Output />)
