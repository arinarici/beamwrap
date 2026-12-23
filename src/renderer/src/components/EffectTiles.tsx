import { useEffect, useRef } from 'react'
import { EFFECTS, isSurfaceEffect, ownContent } from '../../../shared/content'
import type { Content, EffectId } from '../../../shared/content'
import type { Shader } from '../../../shared/shader'
import { EFFECT_COLOR } from '../lib/effects'
import { SceneRenderer } from '../lib/gl'
import { forgetShader } from '../lib/shaders'
import { set, toggleFold, useStore } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'

type EffectContent = Extract<Content, { kind: 'effect' }>

export const newEffect = (effect: EffectId): EffectContent => ({
  kind: 'effect', effect, color: EFFECT_COLOR[effect], speed: 50, intensity: 50, size: 50
})

/** Every effect, running: the ones someone brought in, and the ones that come with the app. One canvas behind the buttons draws them all. */
export function EffectTiles({ current, onPick, onPickShader, replaces = null }: {
  /** An effect, or the id of a shader. */
  current?: string
  onPick: (effect: EffectId) => void
  onPickShader: (shader: Shader) => void
  /** The item a newly made effect takes the place of. */
  replaces?: string | null
}): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const shaders = useStore((s) => s.shaders)
  const latest = useRef(shaders)
  latest.current = shaders

  useEffect(() => {
    const el = host.current!
    const canvas = document.createElement('canvas')
    el.append(canvas)
    const renderer = new SceneRenderer(canvas)
    const background = getComputedStyle(el).getPropertyValue('--panel').trim()
    let ready = 0
    let frame = 0
    const loop = (): void => {
      frame = requestAnimationFrame(loop)
      const dpr = window.devicePixelRatio
      const box = el.getBoundingClientRect()
      const px = (n: number): number => Math.round(n * dpr)
      const own = Object.fromEntries(latest.current.map((s) => [s.id, s]))
      renderer.setShaders(own)
      // One more each frame, so preparing them never blocks the window.
      const swatches = [...el.parentElement!.querySelectorAll<HTMLElement>('[data-effect]')].slice(0, ++ready)
      const tiles = swatches.flatMap((s) => {
        const b = s.getBoundingClientRect()
        const id = s.dataset.effect!
        if (b.bottom < 0 || b.top > window.innerHeight) return []
        const content = own[id] ? ownContent(own[id]) : { ...newEffect(id as EffectId), size: 60 }
        return [{ x: px(b.x - box.x), y: px(b.y - box.y), width: px(b.width), height: px(b.height), id, content }]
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

  const tile = (id: string, name: string, onClick: () => void): React.JSX.Element => (
    <button key={id} className="tile" aria-pressed={id === current} onClick={onClick}>
      <i data-effect={id} />
      <span>{name}</span>
    </button>
  )
  const presets = (surface: boolean): React.JSX.Element => (
    <div className="tiles">{EFFECTS.filter((e) => isSurfaceEffect(e) === surface).map((e) => tile(e, t.effects[e], () => onPick(e)))}</div>
  )
  return (
    <div className="effects">
      <div className="tiles-canvas" ref={host} />
      <Fold id="own" title={t.shader.mine}>
        {shaders.length > 0 && (
          <div className="tiles">
            {shaders.map((s) => (
              <div key={s.id} className="own-tile">
                {tile(s.id, s.name, () => onPickShader(s))}
                <button className="icon-button" aria-label={t.shader.remove(s.name)} title={t.shader.remove(s.name)} onClick={() => forgetShader(s)}>
                  <Icon name="close" />
                </button>
              </div>
            ))}
          </div>
        )}
        <button className="wide" onClick={() => set({ shaderDraft: { code: '', shader: null, replaces } })}>
          <Icon name="add" />
          {t.shader.bring}
        </button>
      </Fold>
      <Fold id="presets" title={t.shader.presets}>
        {presets(false)}
        <h2>{t.content.surfaceEffects}</h2>
        {presets(true)}
      </Fold>
    </div>
  )
}

/** A part of the panel that folds away, and stays that way. */
function Fold({ id, title, children }: { id: string; title: string; children: React.ReactNode }): React.JSX.Element {
  const isOpen = !useStore((s) => s.folded).includes(id)
  return (
    <section className="fold-section">
      <h2>
        <button className="fold" aria-expanded={isOpen} onClick={() => toggleFold(id)}>
          <Icon name="fold" />
          {title}
        </button>
      </h2>
      {isOpen && children}
    </section>
  )
}
