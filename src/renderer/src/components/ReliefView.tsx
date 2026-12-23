import { useEffect, useRef } from 'react'
import type { Relief } from '../../../shared/relief'
import { useStore } from '../store'
import { t } from '../strings'

/** Shows what the app made of an object's shape, so odd results can be understood. */
export function ReliefView({ maskId }: { maskId: string }): React.JSX.Element | null {
  const { reliefs, reading, models } = useStore()
  const relief = reliefs.get(maskId)
  if (!relief)
    return (
      <p className="muted" role="status">
        {models.depth.state === 'ready' ? reading && t.content.reading : t.content.waitingForDepth}
      </p>
    )
  return (
    <div className={`relief-view${reading === maskId ? ' stale' : ''}`}>
      <figure>
        <ReliefPicture relief={relief} show="depth" />
        <figcaption>{t.content.depthMap}</figcaption>
      </figure>
      <figure>
        <ReliefPicture relief={relief} show="facing" />
        <figcaption>{t.content.facingMap}</figcaption>
      </figure>
    </div>
  )
}

function ReliefPicture({ relief, show }: { relief: Relief; show: 'depth' | 'facing' }): React.JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const { width, height, data, inside } = relief
    const image = new ImageData(width, height)
    for (let i = 0; i < data.length; i += 4) {
      const [x, y, depth] = data.subarray(i, i + 3)
      const alpha = 255 * inside[i / 4]
      const z = Math.sqrt(Math.max(1 - x * x - y * y, 0))
      image.data.set(
        show === 'depth'
          ? [255 * depth, 255 * depth, 255 * depth, alpha]
          : [127 + 127 * x, 127 + 127 * y, 127 + 127 * z, alpha],
        i
      )
    }
    canvas.current!.getContext('2d')!.putImageData(image, 0, 0)
  }, [relief, show])
  return <canvas ref={canvas} width={relief.width} height={relief.height} />
}
