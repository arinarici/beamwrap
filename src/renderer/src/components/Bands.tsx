import { useEffect, useRef } from 'react'
import { BANDS, merged, rangeOf } from '../../../shared/bands'
import type { Range } from '../../../shared/bands'
import { onLevels } from '../lib/sound'

export const RANGE_COLOR: Record<Range, string> = { bass: '#ff5a4d', mid: '#ffc53d', treble: '#4da3ff' }

/** The music as it is heard, live: low tones on the left, high ones on the right. */
export function Bands({ count = BANDS }: { count?: number }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const pen = canvas.getContext('2d')!
    const still = Array<number>(BANDS).fill(0)
    const draw = (heard: number[] | null): void => {
      const levels = heard ?? still
      const width = Math.round(canvas.clientWidth * devicePixelRatio)
      const height = Math.round(canvas.clientHeight * devicePixelRatio)
      // Folded away.
      if (!width || !height) return
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
      pen.clearRect(0, 0, width, height)
      const step = width / count
      const bar = Math.max(step * 0.7, 1)
      for (const [i, level] of merged(levels, count).entries()) {
        pen.fillStyle = RANGE_COLOR[rangeOf(Math.floor(((i + 0.5) * BANDS) / count))]
        pen.globalAlpha = 0.18
        pen.fillRect(i * step, 0, bar, height)
        pen.globalAlpha = 1
        pen.fillRect(i * step, height * (1 - level), bar, height * level)
      }
    }
    draw(null)
    // It has no size until the panel around it opens.
    const watcher = new ResizeObserver(() => draw(null))
    watcher.observe(canvas)
    const off = onLevels(draw)
    return () => {
      off()
      watcher.disconnect()
    }
  }, [count])
  return <canvas ref={ref} className="bands" aria-hidden="true" />
}
