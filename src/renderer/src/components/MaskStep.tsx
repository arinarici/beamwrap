import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { rectQuad } from '../../../shared/geometry'
import type { Pt } from '../../../shared/geometry'
import { membersOf } from '../../../shared/group'
import { ADD, ERASE, MAX_FEATHER, MAX_GROW, distanceAt, paintStroke } from '../../../shared/mask'
import type { Surface } from '../../../shared/surface'
import type { GuessSize } from '../../../shared/types'
import type { DrawItem } from '../lib/gl'
import type { Mask } from '../lib/project'
import {
  addMask, chooseMasks, clearMask, clickPhoto, curvePicked, deletePicked, distanceField, editLayers, finishChoice, goTo, mergeMasks,
  patchGroup, patchMask, patchMasks, removeMasks, selectGroup, selectMask, set, setGuess, toggleChoice, ungroup, useStore, warmUp
} from '../store'
import type { Tool } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'
import { MaskList } from './MaskList'
import { OutlinesDialog } from './OutlinesDialog'
import { Popover } from './Popover'
import { SceneCanvas } from './SceneCanvas'
import { ShapeEditor } from './ShapeEditor'
import { Slider } from './Slider'
import { useFit } from './useFit'

const TOOLS: Tool[] = ['add', 'remove', 'brush', 'erase', 'shape']
const GUESSES: GuessSize[] = ['auto', 'small', 'medium', 'large']

export function MaskStep(): React.JSX.Element {
  const { models, tool, busy, doc, activeMaskId, choosing, draft } = useStore()
  const hasShape = doc.masks.some((m) => m.id === activeMaskId && m.shapes.length > 0)
  const model = models.segment
  const editing = tool === 'shape' && hasShape && !draft.length
  const hint = choosing ? t.group.choose : editing ? t.toolHints.shapeEdit : t.toolHints[tool ?? 'none']
  useEffect(warmUp, [model.state])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // The shape tool has its own use for Esc: it drops a half-drawn outline first.
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement) && useStore.getState().tool !== 'shape')
        set({ tool: null, choosing: null })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <main className="workspace">
      <section className="stage-column">
        <div className="toolbar" role="toolbar">
          {TOOLS.map((name) => (
            <button
              key={name}
              className={`tool${tool === name ? ' active' : ''}`}
              aria-pressed={tool === name}
              disabled={(name === 'add' || name === 'remove') && model.state !== 'ready'}
              onClick={() => set({ tool: name, choosing: null })}
            >
              <Icon name={name} />
              {t.tools[name]}
            </button>
          ))}
        </div>
        <div className="hint-row">
          <p className="hint" role="status">
            {busy ? t.mask[busy] : model.state !== 'ready' && (tool === 'add' || tool === 'remove') ? t.model.waiting : hint}
          </p>
          {editing && (
            <button className="title-button primary" onClick={() => set({ tool: null })}>
              {t.mask.done}
            </button>
          )}
        </div>
        <MaskCanvas />
      </section>
      <MaskPanel />
    </main>
  )
}

function MaskCanvas(): React.JSX.Element {
  const { doc, tool, brushSize, activeMaskId, activeGroupId, choosing, pointed, pending, busy } = useStore()
  const photo = doc.photo!
  const viewport = useRef<HTMLDivElement>(null)
  const surfaceEl = useRef<HTMLDivElement>(null)
  const fit = useFit(viewport, photo)
  const [zoom, setZoom] = useState(1)
  const [stroke, setStroke] = useState<Pt[] | null>(null)
  const [cursor, setCursor] = useState<Pt | null>(null)
  const anchor = useRef<{ photo: Pt; client: Pt } | null>(null)

  const shown = { width: fit.width * zoom, height: fit.height * zoom }
  const scale = shown.width / photo.width || 1
  const active = doc.masks.find((m) => m.id === activeMaskId)
  const painting = tool === 'brush' || tool === 'erase'

  const flat = useMemo<Surface>(
    () => ({
      src: rectQuad(0, 0, photo.width, photo.height),
      dst: rectQuad(0, 0, 1, 1),
      grid: 0,
      offsets: [],
      touched: true
    }),
    [photo]
  )
  const items: DrawItem[] = [{ kind: 'photo', surface: flat, opacity: 1 }]
  for (const m of doc.masks) {
    const isPointed = pointed.includes(m.id)
    if (!m.visible && !isPointed) continue
    const on = isPointed || (choosing ? choosing.ids.includes(m.id) : m.id === activeMaskId || (!!activeGroupId && m.group === activeGroupId))
    items.push({
      kind: 'mask', id: m.id, surface: flat, color: m.color, grow: m.grow, feather: m.feather,
      fill: on ? 0.45 : 0.18,
      outline: on ? 2.5 / scale : 1.5 / scale
    })
  }

  const toPhoto = (e: { clientX: number; clientY: number }): Pt => {
    const box = surfaceEl.current!.getBoundingClientRect()
    return {
      x: ((e.clientX - box.left) / box.width) * photo.width,
      y: ((e.clientY - box.top) / box.height) * photo.height
    }
  }

  const zoomTo = (next: number, at?: { clientX: number; clientY: number }): void => {
    const box = viewport.current!.getBoundingClientRect()
    const client = at
      ? { x: at.clientX, y: at.clientY }
      : { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    anchor.current = { photo: toPhoto({ clientX: client.x, clientY: client.y }), client }
    setZoom(Math.min(Math.max(next, 1), 8))
  }

  // Keep the spot under the pointer still while the size changes.
  useLayoutEffect(() => {
    const a = anchor.current
    if (!a) return
    anchor.current = null
    const box = surfaceEl.current!.getBoundingClientRect()
    viewport.current!.scrollLeft += box.left + (a.photo.x / photo.width) * box.width - a.client.x
    viewport.current!.scrollTop += box.top + (a.photo.y / photo.height) * box.height - a.client.y
  }, [zoom, photo])

  // Pinch arrives as ctrl+wheel. React's wheel listeners cannot stop the page from zooming.
  const onWheel = useRef<(e: WheelEvent) => void>(() => {})
  onWheel.current = (e) => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    zoomTo(zoom * Math.exp(-e.deltaY * 0.01), e)
  }
  useEffect(() => {
    const el = viewport.current!
    const handler = (e: WheelEvent): void => onWheel.current(e)
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [])

  const maskAt = (p: Pt): Mask | undefined =>
    doc.masks.findLast((m) => m.visible && distanceAt(distanceField(m.layers), Math.floor(p.x), Math.floor(p.y)) <= m.grow)

  const onPointerDown = (e: React.PointerEvent): void => {
    const p = toPhoto(e)
    if (!tool) {
      const hit = maskAt(p)
      if (hit && choosing) toggleChoice([hit.id])
      else if (hit) selectMask(hit.id)
      return
    }
    if (tool === 'add' || tool === 'remove') {
      const opposite = e.button === 2 || e.altKey
      clickPhoto({ ...p, add: (tool === 'add') !== opposite })
      return
    }
    if (e.button !== 0) return
    if (painting) {
      e.currentTarget.setPointerCapture(e.pointerId)
      setStroke([p])
    }
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    setCursor(toPhoto(e))
    if (stroke) {
      const events = e.nativeEvent.getCoalescedEvents()
      setStroke([...stroke, ...(events.length ? events : [e.nativeEvent]).map(toPhoto)])
    }
  }

  const finishStroke = (): void => {
    if (!stroke) return
    const erase = tool === 'erase'
    // The edge slider moves the visible edge. Correct for it so the result matches the brush circle.
    editLayers((l, m) => paintStroke(l, stroke, brushSize / 2 + (erase ? m.grow : -m.grow), erase ? ERASE : ADD))
    setStroke(null)
  }

  const clicks = (pending?.maskId === activeMaskId ? pending?.clicks : active?.clicks) ?? []
  const path = (points: Pt[]): string => points.map((p) => `${p.x},${p.y}`).join(' ')

  return (
    <div className="stage-frame">
      <div className="viewport" ref={viewport}>
        <div
          ref={surfaceEl}
          className={`mask-surface tool-${tool ?? 'none'}${busy ? ' busy' : ''}`}
          style={shown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={() => setStroke(null)}
          onPointerLeave={() => setCursor(null)}
          onDoubleClick={(e) => !tool && !choosing && maskAt(toPhoto(e))?.shapes.length && set({ tool: 'shape' })}
          onContextMenu={(e) => e.preventDefault()}
        >
          <SceneCanvas
            size={photo}
            photoSize={photo}
            photo={photo.bitmap}
            fields={new Map(doc.masks.map((m) => [m.id, distanceField(m.layers)]))}
            items={() => items}
          />
          <svg className="mask-overlay" viewBox={`0 0 ${photo.width} ${photo.height}`}>
            {stroke && (
              <polyline
                className="stroke"
                points={path(stroke.length > 1 ? stroke : [stroke[0], stroke[0]])}
                strokeWidth={brushSize}
                stroke={tool === 'erase' ? '#ffffff' : (active?.color ?? '#35c8ff')}
              />
            )}
            {painting && cursor && <circle className="brush-cursor" cx={cursor.x} cy={cursor.y} r={brushSize / 2} />}
            {(tool === 'add' || tool === 'remove') &&
              clicks.map((c, i) => (
                <g key={i} transform={`translate(${c.x} ${c.y}) scale(${1 / scale})`} className={c.add ? 'click' : 'click minus'}>
                  <circle r="9" />
                  <path d={c.add ? 'M-4 0h8M0-4v8' : 'M-4 0h8'} />
                </g>
              ))}
          </svg>
          {tool === 'shape' && <ShapeEditor mask={active} photo={photo} scale={scale} />}
        </div>
      </div>
      <div className="zoom">
        <button aria-label={t.mask.zoomOut} disabled={zoom <= 1} onClick={() => zoomTo(zoom / 1.5)}>
          <Icon name="remove" />
        </button>
        <button className="zoom-fit" onClick={() => zoomTo(1)}>
          {zoom === 1 ? t.mask.zoomFit : `${Math.round(zoom * 100)}%`}
        </button>
        <button aria-label={t.mask.zoomIn} disabled={zoom >= 8} onClick={() => zoomTo(zoom * 1.5)}>
          <Icon name="add" />
        </button>
      </div>
    </div>
  )
}

function MaskPanel(): React.JSX.Element {
  const { doc, activeMaskId, activeGroupId, choosing, tool, brushSize, picked } = useStore()
  const [asking, setAsking] = useState(false)
  const active = doc.masks.find((m) => m.id === activeMaskId)
  const group = doc.groups.find((g) => g.id === activeGroupId)
  const shape = tool === 'shape' ? active?.shapes.find((s) => s.id === picked?.shapeId) : undefined
  const point = shape && picked && picked.index !== null ? shape.points[picked.index] : undefined
  return (
    <aside className="panel">
      <div className="panel-scroll">
        <h2>{t.mask.list}</h2>
        {!doc.masks.length && <p className="muted">{t.mask.empty}</p>}
        <MaskList
          look={(masks, g) => ((g ? g === group : masks[0] === active) ? 'active' : '')}
          onPick={(m) => selectMask(m.id)}
          onPickGroup={(g) => selectGroup(g.id)}
          choosing={choosing?.ids}
        >
          {(masks, g) => {
            const visible = masks.some((m) => m.visible)
            const words = g ? t.group : t.mask
            const ids = masks.map((m) => m.id)
            return (
              <>
                <button
                  className="icon-button"
                  aria-label={visible ? words.hide : words.show}
                  title={visible ? words.hide : words.show}
                  onClick={() => patchMasks(ids, null, { visible: !visible })}
                >
                  <Icon name={visible ? 'eye' : 'eyeOff'} />
                </button>
                <button className="icon-button" aria-label={words.remove} title={words.remove} onClick={() => removeMasks(ids)}>
                  <Icon name="trash" />
                </button>
              </>
            )
          }}
        </MaskList>
        {choosing ? (
          <div className="stacked">
            <button className="wide primary" disabled={choosing.ids.length < 2} onClick={finishChoice}>
              {t.group.confirm(choosing.ids.length)}
            </button>
            <button className="wide quiet" onClick={() => set({ choosing: null })}>
              {t.group.cancel}
            </button>
          </div>
        ) : (
          <div className="stacked">
            <button
              className="wide"
              onClick={() => {
                addMask()
                if (!tool) set({ tool: 'add' })
              }}
            >
              <Icon name="add" />
              {t.mask.add}
            </button>
            <button
              className="wide"
              onClick={() => {
                set({ tool: null })
                setAsking(true)
              }}
            >
              <Icon name="sparkle" />
              {t.svg.button}
            </button>
            {doc.masks.length > 1 && (
              <button className="wide" onClick={() => chooseMasks(null)}>
                <Icon name="group" />
                {t.group.make}
              </button>
            )}
          </div>
        )}
        {asking && <OutlinesDialog onClose={() => setAsking(false)} />}

        {(tool === 'brush' || tool === 'erase') && (
          <section className="group">
            <Slider label={t.mask.brushSize} value={brushSize} min={4} max={300} onChange={(v) => set({ brushSize: v })} />
          </section>
        )}

        {tool !== 'shape' && active && active.shapes.length > 0 && (
          <section className="group">
            <button className="wide" onClick={() => set({ tool: 'shape' })}>
              <Icon name="shape" />
              {t.mask.editShape}
            </button>
          </section>
        )}

        {shape && (
          <section className="group">
            {point && (
              <div className="field">
                <span>{t.mask.point}</span>
                <div className="segmented">
                  <button aria-pressed={!point.in && !point.out} onClick={() => curvePicked(false)}>
                    {t.mask.corner}
                  </button>
                  <button aria-pressed={!!(point.in || point.out)} onClick={() => curvePicked(true)}>
                    {t.mask.curve}
                  </button>
                </div>
              </div>
            )}
            <button className="wide" onClick={deletePicked}>
              <Icon name="trash" />
              {point ? t.mask.deletePoint : t.mask.deleteShape}
            </button>
          </section>
        )}

        {group && !choosing && (
          <section className="group">
            <div className="field name-field">
              <input
                aria-label={t.group.rename}
                value={group.name}
                maxLength={40}
                onChange={(e) => patchGroup(group.id, 'name', { name: e.target.value })}
              />
            </div>
            <Edges masks={membersOf(group.id, doc.masks)} />
            <button className="wide" onClick={() => chooseMasks(group.id)}>
              <Icon name="group" />
              {t.group.change}
            </button>
            <button className="wide quiet" onClick={() => ungroup(group.id)}>
              {t.group.ungroup}
            </button>
          </section>
        )}

        {active && !choosing && (
          <section className="group">
            <div className="field name-field">
              <input
                aria-label={t.mask.rename}
                value={active.name}
                maxLength={40}
                onChange={(e) => patchMask(active.id, 'name', { name: e.target.value })}
              />
              <input
                type="color"
                aria-label={t.mask.color}
                title={t.mask.color}
                value={active.color}
                onChange={(e) => patchMask(active.id, 'color', { color: e.target.value })}
              />
            </div>
            {active.clicks.length > 0 && (
              <div className="field">
                <span>{t.mask.guess}</span>
                <div className="segmented">
                  {GUESSES.map((g) => (
                    <button key={g} aria-pressed={active.guess === g} onClick={() => setGuess(active, g)}>
                      {t.mask.guesses[g]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <Edges masks={[active]} />
            {doc.masks.length > 1 && (
              <Popover
                label={t.mask.mergeHint}
                className="wide"
                options={doc.masks
                  .filter((m) => m !== active)
                  .map((m) => ({ label: m.name, icon: 'merge', onPick: () => mergeMasks(active.id, m.id) }))}
              >
                <Icon name="merge" />
                {t.mask.merge}
              </Popover>
            )}
            <button className="wide quiet" onClick={() => clearMask(active.id)}>
              {t.mask.clear}
            </button>
          </section>
        )}
      </div>
      <button className="big primary" disabled={!doc.masks.length} onClick={() => goTo('align')}>
        {t.mask.next}
      </button>
    </aside>
  )
}

/** Moves or softens the edge of one mask, or of all those in a group. */
function Edges({ masks }: { masks: Mask[] }): React.JSX.Element {
  const ids = masks.map((m) => m.id)
  const { grow, feather } = masks[0]
  return (
    <>
      <Slider label={t.mask.grow} value={grow} min={-MAX_GROW} max={MAX_GROW} onChange={(v) => patchMasks(ids, 'grow', { grow: v })} />
      <Slider label={t.mask.feather} value={feather} min={0} max={MAX_FEATHER} onChange={(v) => patchMasks(ids, 'feather', { feather: v })} />
    </>
  )
}
