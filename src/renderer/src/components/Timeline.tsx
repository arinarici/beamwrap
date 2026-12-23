import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MAX_DURATION, MIN_DURATION, rowsOf, showingAt } from '../../../shared/content'
import type { Content, Item, Transition } from '../../../shared/content'
import { shownGroup } from '../../../shared/group'
import type { Shader } from '../../../shared/shader'
import { endDrag, moveItem, patchItem, pickItem, raiseRow, removeItem, set, useStore } from '../store'
import type { Owner } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'
import { Popover } from './Popover'

export function contentName(c: Content, shaders: Record<string, Shader>): string {
  if (c.kind === 'shader') return shaders[c.shaderId]?.name ?? t.shader.unnamed
  if (c.kind === 'effect') return c.mix === undefined ? t.effects[c.effect] : t.content.mixed
  if (c.kind === 'text') return c.text.trim() || t.content.text
  return c.kind === 'color' ? t.content.color : c.name
}

const TRANSITIONS: Transition[] = ['cut', 'fade', 'wipe']
const PADDING = 8
/** The transition button in front of every clip, with its gaps. */
const JOINT = 30

const clampDuration = (s: number): number => Math.min(Math.max(Math.round(s), MIN_DURATION), MAX_DURATION)

/** Follows the pointer until it is let go, even when the thing under it is drawn anew. */
function follow(move: (e: PointerEvent) => void, end: () => void): void {
  const stop = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
    end()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
}

/** What a mask or group shows. Items in a row play in turn; rows play together, the top one in front. */
export function Timeline({ owner }: { owner: Owner }): React.JSX.Element {
  const { doc, itemId, adding, startedAt } = useStore()
  const { items } = owner
  const like = 'layers' in owner && shownGroup(owner, doc.groups)
  const rows = rowsOf(items)
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  /** Pixels per second, frozen while an edge is dragged so that it stays under the pointer. */
  const [frozen, setFrozen] = useState<number | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const raise = rows.length > 1 ? 40 : 0
  const fitting = rows
    .filter((r) => r.length > 1)
    .map((r) => (width - raise - PADDING - JOINT * r.length) / r.reduce((sum, i) => sum + i.duration, 0))
  const scale = frozen ?? Math.max(Math.min(...fitting), 0)

  const playing = rows.some((r) => r.length > 1 && !r.some((i) => i.id === itemId))
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const loop = (): void => {
      frame = requestAnimationFrame(loop)
      for (const row of rowsOf(items)) {
        const track = box.current?.querySelector<HTMLElement>(`[data-layer="${row[0].layer}"]`)
        const head = track?.querySelector<HTMLElement>('.playhead')
        const showing = showingAt(row, Date.now() / 1000 - startedAt, null)
        const clip = showing && track?.querySelector<HTMLElement>(`[data-item="${showing.item.id}"]`)
        if (!head || !clip) continue
        const x = clip.offsetLeft + (showing.local / showing.item.duration) * clip.offsetWidth
        head.style.transform = `translateX(${x}px)`
      }
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [playing, items, startedAt])

  useEffect(() => {
    box.current?.querySelector('.clip.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [itemId])

  const startMove = (e: React.PointerEvent, item: Item): void => {
    if (e.button !== 0) return
    const { clientX, clientY } = e
    let moving = false
    follow(
      (m) => {
        if (!moving && Math.hypot(m.clientX - clientX, m.clientY - clientY) < 6) return
        if (!moving) {
          moving = true
          setDragged(item.id)
          endDrag()
        }
        const tracks = [...box.current!.querySelectorAll<HTMLElement>('[data-layer]')]
        const away = (el: HTMLElement): number => {
          const r = el.getBoundingClientRect()
          return Math.abs(m.clientY - (r.top + r.bottom) / 2)
        }
        const track = tracks.reduce((a, b) => (away(b) < away(a) ? b : a))
        const before = [...track.querySelectorAll<HTMLElement>('[data-item]')].filter((el) => {
          const r = el.getBoundingClientRect()
          return el.dataset.item !== item.id && (r.left + r.right) / 2 < m.clientX
        })
        moveItem(item.id, Number(track.dataset.layer), before.length)
      },
      () => {
        if (moving) endDrag()
        setDragged(null)
      }
    )
  }

  const startStretch = (e: React.PointerEvent, item: Item): void => {
    if (e.button !== 0) return
    e.preventDefault()
    const { clientX } = e
    setFrozen(scale)
    endDrag()
    follow(
      (m) => patchItem(item.id, 'drag-duration', { duration: clampDuration(item.duration + (m.clientX - clientX) / scale) }),
      () => {
        endDrag()
        setFrozen(null)
      }
    )
  }

  const layer = items.find((i) => i.id === itemId)?.layer ?? rows[0]?.[0].layer ?? 0
  return (
    <div className="timeline">
      <div className={frozen === null ? 'rows' : 'rows stretching'} ref={box}>
        {!rows.length && (
          <div className="track">
            <p className="muted">{like ? t.content.likeGroup(like.name) : t.content.empty}</p>
          </div>
        )}
        {rows.toReversed().map((row, fromTop) => (
          <div className="row-line" key={row[0].layer}>
            {rows.length > 1 && (
              <button
                className="icon-button raise"
                aria-label={t.content.raise}
                title={t.content.raise}
                disabled={fromTop === 0}
                onClick={() => raiseRow(owner.id, row[0].layer)}
              >
                <Icon name="raise" />
              </button>
            )}
            <div className="track" data-layer={row[0].layer}>
              {row.map((item) => (
                <Clip
                  key={item.id}
                  item={item}
                  alone={row.length === 1}
                  width={item.duration * scale}
                  selected={item.id === itemId}
                  dragged={item.id === dragged}
                  onMove={startMove}
                  onStretch={startStretch}
                  onStep={(by) => moveItem(item.id, item.layer, row.indexOf(item) + by)}
                />
              ))}
              {row.length > 1 && !row.some((i) => i.id === itemId) && <i className="playhead" />}
            </div>
          </div>
        ))}
      </div>
      {items.length > 0 && (
        <div className="add-clip">
          <button aria-pressed={typeof adding === 'number'} title={t.content.nextHint} onClick={() => set({ adding: layer, itemId: null })}>
            <Icon name="add" />
            {t.content.next}
          </button>
          <button aria-pressed={adding === 'top'} title={t.content.onTopHint} onClick={() => set({ adding: 'top', itemId: null })}>
            <Icon name="layers" />
            {t.content.onTop}
          </button>
        </div>
      )}
    </div>
  )
}

function Clip({ item, alone, width, selected, dragged, onMove, onStretch, onStep }: {
  item: Item
  alone: boolean
  width: number
  selected: boolean
  dragged: boolean
  onMove: (e: React.PointerEvent, item: Item) => void
  onStretch: (e: React.PointerEvent, item: Item) => void
  onStep: (by: number) => void
}): React.JSX.Element {
  const name = contentName(item.content, useStore((s) => s.doc.shaders))
  const step = (e: React.KeyboardEvent, act: (by: number) => void): void => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!by) return
    e.preventDefault()
    e.stopPropagation()
    act(by)
  }
  return (
    <>
      {!alone && (
        <Popover
          label={`${t.content.transition}: ${t.content.transitions[item.transition]}`}
          className="joint"
          options={TRANSITIONS.map((v) => ({
            label: t.content.transitions[v],
            icon: v,
            pressed: v === item.transition,
            onPick: () => patchItem(item.id, null, { transition: v })
          }))}
        >
          <Icon name={item.transition} />
        </Popover>
      )}
      <div
        className={`clip${selected ? ' selected' : ''}${dragged ? ' dragged' : ''}`}
        data-item={item.id}
        style={alone ? { flex: 1 } : { width }}
      >
        <button
          className="clip-main"
          aria-pressed={selected}
          title={name}
          onPointerDown={(e) => onMove(e, item)}
          onClick={() => pickItem(item.id)}
          onKeyDown={(e) => e.altKey && step(e, onStep)}
        >
          <span>{name}</span>
          {!alone && <small>{t.content.seconds(item.duration)}</small>}
        </button>
        <button className="clip-remove" aria-label={t.content.remove(name)} title={t.content.remove(name)} onClick={() => removeItem(item.id)}>
          <Icon name="close" />
        </button>
        {!alone && (
          <div
            className="clip-edge"
            role="slider"
            tabIndex={0}
            aria-label={t.content.duration}
            aria-valuemin={MIN_DURATION}
            aria-valuemax={MAX_DURATION}
            aria-valuenow={item.duration}
            title={t.content.duration}
            onPointerDown={(e) => onStretch(e, item)}
            onKeyDown={(e) => step(e, (by) => patchItem(item.id, 'duration', { duration: clampDuration(item.duration + by) }))}
          />
        )}
      </div>
    </>
  )
}
