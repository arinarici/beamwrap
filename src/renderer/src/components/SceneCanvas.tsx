import { useEffect, useRef } from 'react'
import type { Size } from '../../../shared/surface'
import { SceneRenderer } from '../lib/gl'
import type { DistanceField, DrawItem } from '../lib/gl'

interface Props {
  size: Size
  photoSize: Size
  photo: ImageBitmap | null
  fields: Map<string, DistanceField>
  items: DrawItem[]
}

export function SceneCanvas({ size, photoSize, photo, fields, items }: Props): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const renderer = useRef<SceneRenderer | null>(null)

  // A lost WebGL context cannot be revived on the same canvas, so each mount makes its own.
  useEffect(() => {
    const canvas = document.createElement('canvas')
    host.current!.append(canvas)
    const r = new SceneRenderer(canvas)
    renderer.current = r
    return () => {
      renderer.current = null
      r.dispose()
      canvas.remove()
    }
  }, [])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const r = renderer.current
      if (!r) return
      r.setPhoto(photo)
      r.setMasks(fields)
      r.draw(size, photoSize, items)
    })
    return () => cancelAnimationFrame(frame)
  })

  return <div className="scene-canvas" ref={host} />
}
