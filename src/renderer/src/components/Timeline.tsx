import { useEffect, useRef } from 'react'
import { showingAt } from '../../../shared/content'
import type { Content, Item } from '../../../shared/content'
import { pickItem, set, useStore } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'

export function contentName(c: Content): string {
  if (c.kind === 'effect') return t.effects[c.effect]
  if (c.kind === 'text') return c.text.trim() || t.content.text
  return c.kind === 'color' ? t.content.color : c.name
}

/** The items of one mask in playing order, each as wide as it is long. */
export function Timeline({ items }: { items: Item[] }): React.JSX.Element {
  const { itemId, adding, startedAt } = useStore()
  const track = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLElement>(null)
  const playing = items.length > 1 && !items.some((i) => i.id === itemId)

  useEffect(() => {
    if (!playing) return
    let frame = 0
    const loop = (): void => {
      frame = requestAnimationFrame(loop)
      const showing = showingAt(items, Date.now() / 1000 - startedAt, null)
      const clip = showing && track.current?.querySelectorAll<HTMLElement>('.clip')[items.indexOf(showing.item)]
      if (!clip || !head.current) return
      const x = clip.offsetLeft + (showing.local / showing.item.duration) * clip.offsetWidth
      head.current.style.transform = `translateX(${x}px)`
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [playing, items, startedAt])

  return (
    <div className="timeline">
      <div className="track" ref={track}>
        {!items.length && <p className="muted">{t.content.empty}</p>}
        {items.map((i) => (
          <button
            key={i.id}
            className="clip"
            aria-pressed={i.id === itemId}
            style={{ flexGrow: i.duration }}
            onClick={() => pickItem(i.id)}
          >
            <span>{contentName(i.content)}</span>
            {items.length > 1 && <small>{t.content.seconds(i.duration)}</small>}
          </button>
        ))}
        {playing && <i className="playhead" ref={head} />}
      </div>
      {items.length > 0 && (
        <button className="add-clip" disabled={adding} onClick={() => set({ adding: true, itemId: null })}>
          <Icon name="add" />
          {t.content.add}
        </button>
      )}
    </div>
  )
}
