import { useEffect, useRef } from 'react'
import type { Item } from '../../../shared/content'
import type { DistanceField } from '../../../shared/mask'
import type { Relief } from '../../../shared/relief'
import type { Size } from '../../../shared/surface'
import { SceneRenderer } from '../lib/gl'
import type { DrawItem } from '../lib/gl'

interface Props {
  size: Size
  photoSize: Size
  photo: ImageBitmap | null
  fields: Map<string, DistanceField>
  images?: Map<string, ImageBitmap>
  reliefs?: Map<string, Relief>
  /** Items to load ahead of time. */
  upcoming?: Item[]
  /** What to draw at clock time `now`, in seconds. */
  items: (now: number) => DrawItem[]
  /** Draws every frame instead of only after a change. */
  animated?: boolean
}

const NO_IMAGES = new Map<string, ImageBitmap>()
const NO_RELIEFS = new Map<string, Relief>()
const NO_ITEMS: Item[] = []

export function SceneCanvas(props: Props): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const renderer = useRef<SceneRenderer | null>(null)
  const latest = useRef(props)
  latest.current = props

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

  const paint = (): void => {
    const r = renderer.current
    if (!r) return
    const { size, photoSize, photo, fields, images = NO_IMAGES, reliefs = NO_RELIEFS, upcoming = NO_ITEMS, items } = latest.current
    const now = Date.now() / 1000
    r.setPhoto(photo)
    r.setMasks(fields)
    r.setImages(images)
    r.setReliefs(reliefs)
    r.pool.sync(upcoming)
    r.draw(size, photoSize, items(now), now)
  }

  const { animated = false } = props
  useEffect(() => {
    if (!animated) return
    let frame = 0
    const loop = (): void => {
      frame = requestAnimationFrame(loop)
      paint()
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [animated])

  useEffect(() => {
    if (animated) return
    const frame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(frame)
  })

  return <div className="scene-canvas" ref={host} />
}
