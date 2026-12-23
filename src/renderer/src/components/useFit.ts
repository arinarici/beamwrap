import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { Size } from '../../../shared/surface'

/** Largest size with the given shape that fits inside the element. */
export function useFit(ref: RefObject<HTMLElement | null>, content: Size): Size {
  const [box, setBox] = useState<Size>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setBox({ width, height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  const scale = Math.min(box.width / content.width, box.height / content.height)
  return { width: Math.floor(content.width * scale), height: Math.floor(content.height * scale) }
}
