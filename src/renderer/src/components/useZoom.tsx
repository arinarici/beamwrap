import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { Pt } from '../../../shared/geometry'
import { t } from '../strings'
import { Icon } from './Icon'

const MAX = 8

/**
 * Zooms what is inside a scrolling viewport, by buttons or by pinching. At 1 it fits.
 * `min` is how far out it goes. While `on` is false it stays at 1.
 */
export function useZoom(
  viewport: RefObject<HTMLElement | null>,
  surface: RefObject<HTMLElement | null>,
  min: number,
  on = true
): { zoom: number; buttons: React.JSX.Element | null } {
  const [zoom, setZoom] = useState(1)
  const anchor = useRef<{ at: Pt; client: Pt } | null>(null)

  const zoomTo = (next: number, pointer?: { clientX: number; clientY: number }): void => {
    const view = viewport.current!.getBoundingClientRect()
    const box = surface.current!.getBoundingClientRect()
    const client = pointer
      ? { x: pointer.clientX, y: pointer.clientY }
      : { x: view.left + view.width / 2, y: view.top + view.height / 2 }
    anchor.current = { at: { x: (client.x - box.left) / box.width, y: (client.y - box.top) / box.height }, client }
    // Steps of the buttons would otherwise miss 1 by a rounding error, and never say "Fit" again.
    const to = Math.abs(next - 1) < 0.001 ? 1 : next
    setZoom(Math.min(Math.max(to, min), MAX))
  }

  // Keep the spot under the pointer still while the size changes.
  useLayoutEffect(() => {
    const a = anchor.current
    if (!a) return
    anchor.current = null
    const box = surface.current!.getBoundingClientRect()
    viewport.current!.scrollLeft += box.left + a.at.x * box.width - a.client.x
    viewport.current!.scrollTop += box.top + a.at.y * box.height - a.client.y
  }, [zoom])

  // Pinch arrives as ctrl+wheel. React's wheel listeners cannot stop the page from zooming.
  const onWheel = useRef<(e: WheelEvent) => void>(() => {})
  onWheel.current = (e) => {
    if (!on || (!e.ctrlKey && !e.metaKey)) return
    e.preventDefault()
    zoomTo(zoom * Math.exp(-e.deltaY * 0.01), e)
  }
  useEffect(() => {
    const el = viewport.current!
    const handler = (e: WheelEvent): void => onWheel.current(e)
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [])

  const buttons = (
    <div className="zoom">
      <button aria-label={t.mask.zoomOut} disabled={zoom <= min} onClick={() => zoomTo(zoom / 1.5)}>
        <Icon name="remove" />
      </button>
      <button className="zoom-fit" onClick={() => zoomTo(1)}>
        {zoom === 1 ? t.mask.zoomFit : `${Math.round(zoom * 100)}%`}
      </button>
      <button aria-label={t.mask.zoomIn} disabled={zoom >= MAX} onClick={() => zoomTo(zoom * 1.5)}>
        <Icon name="add" />
      </button>
    </div>
  )
  return on ? { zoom, buttons } : { zoom: 1, buttons: null }
}
