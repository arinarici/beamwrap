import { useEffect, useRef } from 'react'
import { EFFECTS, isSurfaceEffect } from '../../../shared/content'
import type { Content, EffectId } from '../../../shared/content'
import { EFFECT_COLOR } from '../lib/effects'
import { SceneRenderer } from '../lib/gl'
import { t } from '../strings'

type EffectContent = Extract<Content, { kind: 'effect' }>

export const newEffect = (effect: EffectId): EffectContent => ({
  kind: 'effect', effect, color: EFFECT_COLOR[effect], speed: 50, intensity: 50, size: 50
})

/** Every effect, running. One canvas behind the buttons draws them all. */
export function EffectTiles({ current, onPick }: { current?: EffectId; onPick: (effect: EffectId) => void }): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = host.current!
    const canvas = document.createElement('canvas')
    el.append(canvas)
    const renderer = new SceneRenderer(canvas)
    const swatches = [...el.parentElement!.querySelectorAll<HTMLElement>('[data-effect]')]
    const background = getComputedStyle(el).getPropertyValue('--panel').trim()
    let ready = 0
    let frame = 0
    const loop = (): void => {
      frame = requestAnimationFrame(loop)
      const dpr = window.devicePixelRatio
      const box = el.getBoundingClientRect()
      const px = (n: number): number => Math.round(n * dpr)
      // One more each frame, so preparing them never blocks the window.
      const tiles = swatches.slice(0, ++ready).map((s) => {
        const b = s.getBoundingClientRect()
        const effect = s.dataset.effect as EffectId
        return {
          x: px(b.x - box.x), y: px(b.y - box.y), width: px(b.width), height: px(b.height),
          id: effect, content: { ...newEffect(effect), size: 60 }
        }
      })
      renderer.drawTiles({ width: px(box.width), height: px(box.height) }, tiles, performance.now() / 1000, background)
    }
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      renderer.dispose()
      canvas.remove()
    }
  }, [])

  const tiles = (surface: boolean): React.JSX.Element => (
    <div className="tiles">
      {EFFECTS.filter((e) => isSurfaceEffect(e) === surface).map((e) => (
        <button key={e} className="tile" aria-pressed={e === current} onClick={() => onPick(e)}>
          <i data-effect={e} />
          {t.effects[e]}
        </button>
      ))}
    </div>
  )
  return (
    <div className="effects">
      <div className="tiles-canvas" ref={host} />
      {tiles(false)}
      <h2>{t.content.surfaceEffects}</h2>
      {tiles(true)}
    </div>
  )
}
