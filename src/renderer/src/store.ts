import { create } from 'zustand'
import { leaderOf, relink, surfaceOf } from '../../shared/align'
import { MAX_DURATION, MIN_DURATION, isPicture, moveItemTo, raiseLayer } from '../../shared/content'
import type { Content, Item, Place } from '../../shared/content'
import { cellQuads } from '../../shared/geometry'
import type { Pt, Quad } from '../../shared/geometry'
import { emptyHistory, record, redo, undo } from '../../shared/history'
import type { History } from '../../shared/history'
import { ADD, KEEP, drawnOn, emptyLayers, isFilled, maskCorners, outline, removeSpecks, signedDistance } from '../../shared/mask'
import type { MaskLayers } from '../../shared/mask'
import type { ModelName } from '../../shared/models'
import { CENTRED, withTurn } from '../../shared/place'
import type { Relief } from '../../shared/relief'
import { corner, encloses, fillShapes, setCurved } from '../../shared/shape'
import type { PenPoint, Shape } from '../../shared/shape'
import { fittedSurface, followMask, movePhotoPoint, movePoint, rebuild, surfacePoints } from '../../shared/surface'
import type { GridSize, PointId, Size, Surface } from '../../shared/surface'
import type { Click, DragPhase, GuessSize, Mode, ModelStatus, OutputStatus, Part, Scene } from '../../shared/types'
import type { DistanceField } from './lib/gl'
import type { Photo } from './lib/photo'
import { EMPTY_DOC } from './lib/project'
import type { Doc, Mask } from './lib/project'
import { preparePhoto, segment } from './lib/segment'
import { t } from './strings'

export type Step = 'photo' | 'mask' | 'align' | 'content'
export type Tool = 'add' | 'remove' | 'brush' | 'erase' | 'shape'

interface State {
  doc: Doc
  history: History<Doc>
  /** Doc as last saved or opened; anything else is unsaved. */
  savedDoc: Doc
  fileName: string | null
  step: Step
  /** Null leaves the masks alone: clicks only pick one. */
  tool: Tool | null
  brushSize: number
  /** Points of the outline being drawn, before it is closed. */
  draft: PenPoint[]
  /** Shape being edited, and its picked point if there is one. */
  picked: { shapeId: string; index: number | null } | null
  activeMaskId: string | null
  /** In Align: edit the active mask's own alignment instead of the shared one. */
  alignMaskId: string | null
  selected: PointId | null
  mode: Mode
  photoOpacity: number
  /** Item being edited. It stays on screen until it is let go. */
  itemId: string | null
  /** Choosing what to add: into a layer, after its other items, or on top of everything. */
  adding: number | 'top' | null
  startedAt: number
  output: OutputStatus
  models: Record<ModelName, ModelStatus>
  /** The shape of what each mask covers, for the masks whose effects need it. */
  reliefs: Map<string, Relief>
  /** Mask whose shape is being read. */
  reading: string | null
  busy: 'preparing' | 'selecting' | null
  /** Clicks the AI is still working on. */
  pending: { maskId: string; clicks: Click[] } | null
  error: string | null
}

export const useStore = create<State>()(() => ({
  doc: EMPTY_DOC,
  history: emptyHistory<Doc>(),
  savedDoc: EMPTY_DOC,
  fileName: null,
  step: 'photo',
  tool: 'add',
  brushSize: 40,
  draft: [],
  picked: null,
  activeMaskId: null,
  alignMaskId: null,
  selected: null,
  mode: 'align',
  photoOpacity: 0.5,
  itemId: null,
  adding: null,
  startedAt: Date.now() / 1000,
  output: { open: false, displayId: null, size: { width: 1920, height: 1080 }, displays: [] },
  models: { segment: { state: 'missing' }, depth: { state: 'missing' } },
  reliefs: new Map(),
  reading: null,
  busy: null,
  pending: null,
  error: null
}))

const get = useStore.getState
export const set = useStore.setState

const COLORS = ['#35c8ff', '#ff5fa2', '#ffd23f', '#5cf08a', '#b18cff', '#ff8a3d', '#4a7dff', '#ff5a4d', '#2fe0c8', '#d6ff5c']

/** A color no mask has yet, or else the one used least. */
function freeColor(used: string[]): string {
  const uses = COLORS.map((c) => used.filter((u) => u === c).length)
  return COLORS[uses.indexOf(Math.min(...uses))]
}

// ---- Derived data, cached because layers never change in place ----

function cached<T>(compute: (m: MaskLayers) => T): (m: MaskLayers) => T {
  const cache = new WeakMap<MaskLayers, T>()
  return (m) => {
    if (!cache.has(m)) cache.set(m, compute(m))
    return cache.get(m)!
  }
}

const maskOutline = cached(outline)

/** Runs on every step of a drag, while the masks rarely change: remember recent answers. */
const recentCorners: { outlines: Pt[][]; corners: Quad | null }[] = []

function cornersOf(masks: Mask[]): Quad | null {
  const outlines = masks.map((m) => maskOutline(m.layers))
  const known = recentCorners.find(
    (r) => r.outlines.length === outlines.length && r.outlines.every((o, i) => o === outlines[i])
  )
  if (known) return known.corners
  const corners = maskCorners(outlines)
  recentCorners.unshift({ outlines, corners })
  recentCorners.length = Math.min(recentCorners.length, 16)
  return corners
}

export const distanceField = cached(
  (m): DistanceField => ({ width: m.width, height: m.height, data: signedDistance(m) })
)

// ---- Document changes ----

/** Keeps the alignment points on the corners of the masks they move. */
function refit(doc: Doc, output: Size): Doc {
  if (!doc.photo) return doc
  const follow = (s: Surface, masks: Mask[]): Surface => {
    const corners = cornersOf(masks)
    return corners ? followMask(s, corners) : s
  }
  // Until something is aligned, the photo stays centred on the projector.
  const base = doc.shared?.touched ? doc.shared : fittedSurface(doc.photo, output)
  return {
    ...doc,
    shared: follow(base, doc.masks.filter((m) => !leaderOf(m, doc.masks))),
    masks: doc.masks.map((m) => {
      if (!m.own) return m
      const own = follow(m.own, doc.masks.filter((f) => leaderOf(f, doc.masks) === m))
      return own === m.own ? m : { ...m, own }
    })
  }
}

/** Keeps masks that move together together, and lets a mask that was empty join the object it is drawn on. */
function link(before: Mask[], after: Mask[]): Mask[] {
  if (before === after) return after
  const masks = relink(before, after)
  return masks.map((m) => {
    const old = before.find((b) => b.id === m.id)
    if (m.own || !old || old.layers === m.layers || maskOutline(old.layers).length || !maskOutline(m.layers).length) return m
    const object = drawnOn(m.layers, masks.filter((o) => o !== m))
    return object ? { ...m, follows: leaderOf(object, masks)?.id ?? null } : m
  })
}

let lastKey: string | null = null
let lastChange = 0

/**
 * The only way to edit the document. Changes sharing a `key` in quick
 * succession (a drag, a slider) become one undo step.
 */
export function change(key: string | null, edit: (doc: Doc) => Doc): void {
  const { doc, history, output } = get()
  const edited = edit(doc)
  if (edited === doc) return
  const now = Date.now()
  const merge = key !== null && key === lastKey && (key.startsWith('drag') || now - lastChange < 1000)
  lastKey = key
  lastChange = now
  const linked = { ...edited, masks: link(doc.masks, edited.masks) }
  set({ doc: refit(linked, output.size), history: merge ? history : record(history, doc) })
}

export const endDrag = (): void => {
  lastKey = null
}

function editMask(id: string, edit: (m: Mask) => Mask): (doc: Doc) => Doc {
  return (doc) => ({ ...doc, masks: doc.masks.map((m) => (m.id === id ? edit(m) : m)) })
}

export function patchMask(id: string, key: string | null, patch: Partial<Mask>): void {
  change(key && `${key}:${id}`, editMask(id, (m) => ({ ...m, ...patch })))
}

function afterJump(history: History<Doc>, doc: Doc): void {
  lastKey = null
  cancelSegment()
  const { activeMaskId, alignMaskId, step, output } = get()
  const has = (id: string | null): boolean => doc.masks.some((m) => m.id === id)
  set({
    history,
    doc: refit(doc, output.size),
    activeMaskId: has(activeMaskId) ? activeMaskId : (doc.masks.at(-1)?.id ?? null),
    alignMaskId: doc.masks.find((m) => m.id === alignMaskId)?.own ? alignMaskId : null,
    selected: null,
    picked: null,
    itemId: doc.masks.some((m) => m.items.some((i) => i.id === get().itemId)) ? get().itemId : null,
    adding: null,
    step: doc.photo ? step : 'photo'
  })
}

/** While drawing an outline, undo takes back its last point. */
export function undoChange(): void {
  const { draft, history, doc } = get()
  if (draft.length) set({ draft: draft.slice(0, -1) })
  else afterJump(...undo(history, doc))
}
export const redoChange = (): void => afterJump(...redo(get().history, get().doc))

export function loadDoc(doc: Doc, fileName: string | null, saved: boolean): void {
  cancelSegment()
  lastKey = null
  const fitted = refit(doc, get().output.size)
  set({
    doc: fitted,
    savedDoc: saved ? fitted : EMPTY_DOC,
    history: emptyHistory(),
    fileName,
    activeMaskId: doc.masks[0]?.id ?? null,
    alignMaskId: null,
    selected: null,
    picked: null,
    draft: [],
    pending: null,
    mode: 'align'
  })
  if (!doc.photo) goTo('photo')
  else if (doc.masks.some((m) => m.items.length)) goTo('content')
  else goTo(doc.masks.length && doc.shared?.touched ? 'align' : 'mask')
}

export function setPhoto(photo: Photo): void {
  cancelSegment()
  change(null, () => ({ ...EMPTY_DOC, photo }))
  set({ step: 'mask', tool: 'add', activeMaskId: null, alignMaskId: null, selected: null })
}

export function setOutput(output: OutputStatus): void {
  set({ output, doc: refit(get().doc, output.size) })
}

// ---- Masks ----

export function addMask(): string | null {
  const { doc } = get()
  if (!doc.photo) return null
  const id = crypto.randomUUID()
  const names = new Set(doc.masks.map((m) => m.name))
  let n = 1
  while (names.has(t.mask.name(n))) n++
  const mask: Mask = {
    id,
    name: t.mask.name(n),
    color: freeColor(doc.masks.map((m) => m.color)),
    visible: true,
    grow: 0,
    feather: 0,
    clicks: [],
    guess: 'auto',
    shapes: [],
    own: null,
    follows: null,
    items: [],
    part: null,
    layers: emptyLayers(doc.photo.width, doc.photo.height)
  }
  change(null, (d) => ({ ...d, masks: [...d.masks, mask] }))
  set({ activeMaskId: id })
  return id
}

export function removeMask(id: string): void {
  cancelSegment()
  change(null, (d) => ({ ...d, masks: d.masks.filter((m) => m.id !== id) }))
  const { activeMaskId, alignMaskId, doc } = get()
  if (activeMaskId === id) set({ activeMaskId: doc.masks.at(-1)?.id ?? null })
  if (alignMaskId === id) set({ alignMaskId: null, selected: null })
}

const isPlain = (m: Mask): boolean => !m.layers.auto.includes(1) && m.layers.edits.every((v) => v === KEEP)

/**
 * Makes `keep` cover the others as well. Drawn shapes stay editable; anything
 * else becomes brush work, which later clicks leave alone. It goes on showing
 * what it showed, or if that is nothing, what the others showed.
 */
function join(keep: Mask, others: Mask[], patch: Partial<Mask>): void {
  const all = [keep, ...others]
  const { width, height } = keep.layers
  const blank = emptyLayers(width, height)
  const shapes = all.every(isPlain) ? all.flatMap((m) => m.shapes) : []
  const layers = shapes.length
    ? { ...blank, shapes: fillShapes(shapes, width, height) }
    : { ...blank, edits: blank.edits.map((_, i) => (all.some((m) => isFilled(m.layers, i)) ? ADD : KEEP)) }
  const items = all.find((m) => m.items.length)?.items ?? []
  const gone = new Set(others.map((m) => m.id))
  cancelSegment()
  change(null, (d) => ({
    ...d,
    masks: d.masks
      .filter((m) => !gone.has(m.id))
      .map((m) => (m.id === keep.id ? { ...m, visible: true, clicks: [], shapes, layers, items, ...patch } : m))
  }))
  if (gone.has(get().alignMaskId ?? '')) set({ alignMaskId: null, selected: null })
  set({ picked: null })
}

export function mergeMasks(id: string, otherId: string): void {
  const { masks } = get().doc
  const keep = masks.find((m) => m.id === id)
  const other = masks.find((m) => m.id === otherId)
  if (keep && other) join(keep, [other], {})
}

function isPartOf(m: Mask, of: string): boolean {
  for (let p = m.part; p; p = p.parent) if (p.of === of) return true
  return false
}

/** Undoes a split at any later time. */
export function mergeParts(id: string): void {
  const { masks } = get().doc
  const keep = masks.find((m) => m.id === id)
  if (!keep?.part) return
  const { of, name, color, outline: drawn, parent } = keep.part
  const others = masks.filter((m) => m !== keep && isPartOf(m, of))
  const patch: Partial<Mask> = { name, color, part: parent }
  const { width, height } = keep.layers
  if (drawn && [keep, ...others].every(isPlain)) {
    // Parts that were not reshaped go back to the outline they were cut from.
    const before = fillShapes([drawn], width, height)
    const after = fillShapes([keep, ...others].flatMap((m) => m.shapes), width, height)
    const wrong = before.reduce((sum, v, i) => sum + (v === after[i] ? 0 : 1), 0)
    if (wrong < before.reduce((sum, v) => sum + v, 0) * 0.01)
      Object.assign(patch, { shapes: [drawn], layers: { ...emptyLayers(width, height), shapes: before } })
  }
  join(keep, others, patch)
  pickMask(id)
}

/** The mask to draw on, made on demand so the first click just works. */
function maskToEdit(): Mask | undefined {
  const id = get().doc.masks.some((m) => m.id === get().activeMaskId) ? get().activeMaskId : addMask()
  return get().doc.masks.find((m) => m.id === id)
}

export function editLayers(edit: (layers: MaskLayers, mask: Mask) => MaskLayers): void {
  const mask = maskToEdit()
  if (mask) change(null, editMask(mask.id, (m) => ({ ...m, visible: true, layers: edit(m.layers, m) })))
}

export function clearMask(id: string): void {
  cancelSegment()
  change(
    null,
    editMask(id, (m) => ({ ...m, clicks: [], shapes: [], grow: 0, feather: 0, layers: emptyLayers(m.layers.width, m.layers.height) }))
  )
}

// ---- Shapes ----

function setShapes(mask: Mask, shapes: Shape[]): void {
  const { width, height } = mask.layers
  change(
    null,
    editMask(mask.id, (m) => ({
      ...m,
      visible: true,
      shapes,
      layers: { ...m.layers, shapes: fillShapes(shapes, width, height) }
    }))
  )
}

const shapeOwner = (shapeId: string): Mask | undefined =>
  get().doc.masks.find((m) => m.shapes.some((s) => s.id === shapeId))

export function closeDraft(): void {
  const { draft } = get()
  set({ draft: [] })
  if (!encloses(draft)) return
  const mask = maskToEdit()
  if (!mask) return
  const shape: Shape = { id: crypto.randomUUID(), points: draft }
  setShapes(mask, [...mask.shapes, shape])
  set({ picked: { shapeId: shape.id, index: null } })
}

/** Stores edited points. A shape left with no area is removed. */
export function setShapePoints(shapeId: string, points: PenPoint[]): void {
  const mask = shapeOwner(shapeId)
  if (!mask) return
  const keep = encloses(points)
  setShapes(mask, mask.shapes.flatMap((s) => (s.id !== shapeId ? [s] : keep ? [{ ...s, points }] : [])))
  if (!keep) set({ picked: null })
}

/** Deletes the picked point, or the whole shape when no point is picked. */
export function deletePicked(): void {
  const { picked } = get()
  const points = picked && shapeOwner(picked.shapeId)?.shapes.find((s) => s.id === picked.shapeId)?.points
  if (!points) return
  setShapePoints(picked.shapeId, picked.index === null ? [] : points.toSpliced(picked.index, 1))
  if (get().picked) set({ picked: { shapeId: picked.shapeId, index: null } })
}

export function curvePicked(curved: boolean): void {
  const { picked } = get()
  const points = picked && shapeOwner(picked.shapeId)?.shapes.find((s) => s.id === picked.shapeId)?.points
  if (points && picked.index !== null) setShapePoints(picked.shapeId, setCurved(points, picked.index, curved))
}

// ---- Smart selection ----

let ticket = 0

function cancelSegment(): void {
  ticket++
  set({ pending: null, busy: null })
}

export function warmUp(): void {
  const { doc, models, step } = get()
  if (doc.photo && models.segment.state === 'ready' && step === 'mask') void prepare(doc.photo)
}

async function prepare(photo: Photo): Promise<boolean> {
  const mine = ticket
  const timer = setTimeout(() => mine === ticket && !get().busy && set({ busy: 'preparing' }), 100)
  try {
    await preparePhoto(photo)
    return true
  } catch {
    set({ error: t.errors.segment })
    return false
  } finally {
    clearTimeout(timer)
    if (get().busy === 'preparing') set({ busy: null })
  }
}

async function select(maskId: string, clicks: Click[], guess: GuessSize): Promise<void> {
  const { photo } = get().doc
  if (!photo) return
  const mine = ++ticket
  set({ pending: { maskId, clicks }, busy: 'selecting' })
  try {
    await preparePhoto(photo)
    const auto = clicks.some((c) => c.add)
      ? removeSpecks(await segment(clicks, guess), photo.width, photo.height)
      : new Uint8Array(photo.width * photo.height)
    if (mine !== ticket) return
    change(null, editMask(maskId, (m) => ({ ...m, visible: true, clicks, guess, layers: { ...m.layers, auto } })))
  } catch {
    if (mine === ticket) set({ error: t.errors.segment })
  } finally {
    if (mine === ticket) set({ pending: null, busy: null })
  }
}

export function clickPhoto(click: Click): void {
  if (get().models.segment.state !== 'ready') return
  const mask = maskToEdit()
  if (!mask) return
  const { pending } = get()
  const clicks = pending?.maskId === mask.id ? pending.clicks : mask.clicks
  void select(mask.id, [...clicks, click], mask.guess)
}

export function setGuess(mask: Mask, guess: GuessSize): void {
  if (mask.clicks.length) void select(mask.id, mask.clicks, guess)
  else patchMask(mask.id, null, { guess })
}

// ---- Alignment ----

export function currentSurface(s: Pick<State, 'doc' | 'alignMaskId'>): Surface | null {
  return s.doc.masks.find((m) => m.id === s.alignMaskId)?.own ?? s.doc.shared
}

function editSurface(key: string | null, edit: (s: Surface) => Surface): boolean {
  const { alignMaskId } = get()
  const before = currentSurface(get())
  if (!before) return false
  const after = edit(before)
  if (after === before) return false
  change(key, (doc) =>
    doc.masks.some((m) => m.id === alignMaskId && m.own)
      ? editMask(alignMaskId!, (m) => ({ ...m, own: after }))(doc)
      : { ...doc, shared: after }
  )
  return true
}

export function dragPoint(id: PointId, to: Pt, phase: DragPhase): void {
  if (phase !== 'end') editSurface(`drag:${id}`, (s) => movePoint(s, id, to))
  else endDrag()
}

export function dragPhotoPoint(i: number, to: Pt, phase: DragPhase): void {
  const { photo } = get().doc
  if (!photo) return
  const inside = { x: Math.min(Math.max(to.x, 0), photo.width), y: Math.min(Math.max(to.y, 0), photo.height) }
  if (phase !== 'end') editSurface(`drag-photo:${i}`, (s) => movePhotoPoint(s, i, inside))
  else endDrag()
}

/** Gives up hand-placed photo points. The picture stays where it is. */
export function pointsToMask(): void {
  const { doc, alignMaskId } = get()
  const own = doc.masks.find((m) => m.id === alignMaskId && m.own)
  const corners = cornersOf(doc.masks.filter((m) => leaderOf(m, doc.masks) === (own ?? null)))
  if (corners) editSurface(null, (s) => ({ ...rebuild(s, corners, s.grid), manual: false }))
}

/** Moves the selected point by whole projector pixels. */
export function nudge(dx: number, dy: number): void {
  const { selected, output, mode } = get()
  if (!selected || mode !== 'align') return
  editSurface(`nudge:${selected}`, (s) => {
    const at = surfacePoints(s).find((p) => p.id === selected)?.at
    if (!at) return s
    return movePoint(s, selected, { x: at.x + dx / output.size.width, y: at.y + dy / output.size.height })
  })
}

export function setGrid(grid: GridSize): void {
  editSurface(null, (s) => (s.grid === grid ? s : { ...rebuild(s, s.src, grid), touched: true }))
  set({ selected: null })
}

export function resetAlignment(): void {
  const { alignMaskId, doc, output } = get()
  const own = doc.masks.find((m) => m.id === alignMaskId && m.own)
  if (own) change(null, (d) => (d.shared ? editMask(own.id, (m) => ({ ...m, own: ownFrom(d.shared!, m) }))(d) : d))
  else change(null, (d) => (d.photo ? { ...d, shared: fittedSurface(d.photo, output.size) } : d))
  set({ selected: null })
}

/** The same position on the wall, with points around one mask only. */
const ownFrom = (s: Surface, mask: Mask): Surface => ({
  ...rebuild(s, cornersOf([mask]) ?? s.src, s.grid), touched: true, manual: false
})

/** Lets a mask move by itself. It starts where it already is. */
export function alignAlone(id: string): void {
  const mask = get().doc.masks.find((m) => m.id === id)
  const surface = mask && surfaceOf(mask, get().doc)
  if (surface && !mask.own) patchMask(id, null, { own: ownFrom(surface, mask), follows: null })
  set({ alignMaskId: id, selected: null })
}

/** Lets a mask move with another one that has its own alignment, or with everything. */
export function alignWith(id: string, leader: string | null): void {
  const mask = get().doc.masks.find((m) => m.id === id)
  if (mask?.own || mask?.follows !== leader) patchMask(id, null, { own: null, follows: leader })
  set({ alignMaskId: leader, selected: null })
}

// ---- Content ----

const now = (): number => Date.now() / 1000

/** Moves between steps. The projector follows: guides while aligning, the show while adding content. */
export function goTo(step: Step): void {
  set({ step, selected: null, adding: null, itemId: null })
  if (step === 'align') set({ mode: 'align' })
  if (step !== 'content') return
  const { doc, activeMaskId } = get()
  set({ mode: 'show', startedAt: now() })
  const id = doc.masks.some((m) => m.id === activeMaskId) ? activeMaskId : (doc.masks[0]?.id ?? null)
  if (id) pickMask(id)
}

/** A mask with a single item opens it straight away. */
export function pickMask(id: string): void {
  const items = get().doc.masks.find((m) => m.id === id)?.items ?? []
  set({ activeMaskId: id, adding: null, itemId: items.length === 1 ? items[0].id : null })
}

export function pickItem(id: string): void {
  const mask = get().doc.masks.find((m) => m.items.some((i) => i.id === id))
  if (mask) set({ activeMaskId: mask.id, itemId: id, adding: null })
}

/** Lets go of the item being edited and plays every mask from the start. */
export function playAll(): void {
  set({ itemId: null, adding: null, mode: 'show', startedAt: now() })
}

interface AddOptions {
  duration?: number
  image?: Photo
  /** Where to put it. Otherwise whatever the user chose with the Add buttons. */
  layer?: number | 'top'
}

/** Goes after the items of its layer, or in a new layer on top. */
export function addItem(content: Content, options: AddOptions = {}): void {
  const { activeMaskId, adding, doc } = get()
  const mask = doc.masks.find((m) => m.id === activeMaskId)
  if (!mask) return
  const layers = mask.items.map((i) => i.layer)
  const wanted = options.layer ?? adding ?? Math.min(...layers, Infinity)
  const layer = !layers.length ? 0 : wanted === 'top' ? Math.max(...layers) + 1 : wanted
  const duration = Math.min(Math.max(Math.round(options.duration ?? 10), MIN_DURATION), MAX_DURATION)
  // On top of something else a picture starts small, so that what is below stays in view.
  const small = wanted === 'top' && layers.length > 0
  // After a picture that was given a place in a layout, the next one takes over that place.
  const before = mask.items.filter((i) => i.layer === layer).map((i) => i.content).filter(isPicture).at(-1)
  const place = small ? { ...CENTRED, zoom: 0.5 } : before?.fit === 'fit' ? before.place : undefined
  const placed: Content = isPicture(content) && !content.place && place ? { ...content, fit: 'fit', place } : content
  const item: Item = { id: crypto.randomUUID(), content: placed, duration, transition: 'fade', layer }
  change(null, (d) => {
    const next = editMask(mask.id, (m) => ({ ...m, visible: true, items: [...m.items, item] }))(d)
    const { image } = options
    return image && content.kind === 'image' ? { ...next, images: { ...next.images, [content.imageId]: image } } : next
  })
  pickItem(item.id)
  set({ startedAt: now() })
}

export function patchItem(id: string, key: string | null, patch: Partial<Item>): void {
  change(key && `${key}:${id}`, (d) => ({
    ...d,
    masks: d.masks.map((m) =>
      m.items.some((i) => i.id === id)
        ? { ...m, items: m.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }
        : m
    )
  }))
}

export function replaceImage(itemId: string, content: Extract<Content, { kind: 'image' }>, image: Photo): void {
  change(null, (d) => ({
    ...d,
    images: { ...d.images, [content.imageId]: image },
    masks: d.masks.map((m) => ({ ...m, items: m.items.map((i) => (i.id === itemId ? { ...i, content } : i)) }))
  }))
}

export function removeItem(id: string): void {
  change(null, (d) => ({ ...d, masks: d.masks.map((m) => ({ ...m, items: m.items.filter((i) => i.id !== id) })) }))
  if (get().activeMaskId) pickMask(get().activeMaskId!)
}

const maskOf = (itemId: string): Mask | undefined => get().doc.masks.find((m) => m.items.some((i) => i.id === itemId))

export const findItem = (id: string | null): Item | undefined =>
  get().doc.masks.flatMap((m) => m.items).find((i) => i.id === id)

/** Called again and again during a drag, which counts as one change until `endDrag`. */
export function moveItem(id: string, layer: number, index: number): void {
  const mask = maskOf(id)
  if (!mask) return
  const items = moveItemTo(mask.items, id, layer, index)
  if (items !== mask.items) patchMask(mask.id, 'drag-item', { items })
}

export function raiseRow(maskId: string, layer: number): void {
  change(null, editMask(maskId, (m) => ({ ...m, items: raiseLayer(m.items, layer) })))
}

export function placePicture(id: string, key: string | null, place: Place): void {
  const content = findItem(id)?.content
  if (content && isPicture(content)) patchItem(id, key, { content: { ...content, place } })
}

export function turnItem(id: string, key: string | null, turn: number): void {
  const content = findItem(id)?.content
  if (content) patchItem(id, key, { content: withTurn(content, turn) })
}

/** Moves the picture being edited by about `dx`, `dy` screen pixels. */
export function nudgePicture(dx: number, dy: number): boolean {
  const { itemId } = get()
  const content = findItem(itemId)?.content
  if (!itemId || !content || !isPicture(content)) return false
  const from = content.place ?? CENTRED
  placePicture(itemId, 'nudge', { ...from, x: from.x + dx / 1000, y: from.y + dy / 1000 })
  return true
}

/**
 * Cuts a mask into parts that each show their own content. The cuts follow
 * the surface's perspective. The first part keeps what the mask showed.
 */
export function splitMask(id: string, columns: number, rows: number): void {
  const mask = get().doc.masks.find((m) => m.id === id)
  const frame = mask && cornersOf([mask])
  if (!mask || !frame) return
  const { width, height } = mask.layers
  const [outlineShape] = mask.shapes
  const straight =
    mask.shapes.length === 1 && outlineShape.points.length === 4 && outlineShape.points.every((p) => !p.in && !p.out)
  // Four plain corners give parts that can still be edited as shapes. Anything else is cut pixel by pixel.
  const plain = straight && isPlain(mask)
  const blank = emptyLayers(width, height)
  const part: Part = {
    of: crypto.randomUUID(), name: mask.name, color: mask.color, outline: plain ? outlineShape : null, parent: mask.part
  }
  const used = get().doc.masks.map((m) => m.color)
  const parts = cellQuads(frame, columns, rows, plain ? 0 : 0.25).map((quad, i): Mask => {
    const shape: Shape = { id: crypto.randomUUID(), points: quad.map(corner) }
    const cell = fillShapes([shape], width, height)
    const color = i ? freeColor(used) : mask.color
    used.push(color)
    return {
      ...mask,
      id: crypto.randomUUID(),
      name: `${mask.name}.${i + 1}`,
      color,
      part,
      clicks: [],
      guess: 'auto',
      shapes: plain ? [shape] : [],
      items: i ? [] : mask.items,
      layers: plain
        ? { ...blank, shapes: cell }
        : { ...blank, edits: cell.map((v, k) => (v && isFilled(mask.layers, k) ? ADD : KEEP)) }
    }
  })
  const usable = parts.filter((p) => cornersOf([p]))
  const [lead] = usable
  // Parts of a mask with its own alignment go on moving together, and so does whatever followed it.
  if (mask.own) for (const p of usable) if (p !== lead) Object.assign(p, { own: null, follows: lead.id })
  change(null, (d) => ({
    ...d,
    masks: d.masks.flatMap((m) => (m.id === id ? usable : [m.follows === id ? { ...m, follows: lead.id } : m]))
  }))
  if (get().alignMaskId === id) set({ alignMaskId: lead.id, selected: null })
  // On to the part that still needs content.
  pickMask((usable.find((p) => !p.items.length) ?? usable[0]).id)
}

export function toggleMode(): void {
  set((s) => ({ mode: s.mode === 'align' ? 'show' : 'align' }))
}

export function currentScene(s: State): Scene {
  return {
    photo: s.doc.photo && { width: s.doc.photo.width, height: s.doc.photo.height },
    masks: s.doc.masks.map((m) => {
      const { layers: _layers, ...info } = m
      return { ...info, frame: cornersOf([m]) }
    }),
    shared: s.doc.shared,
    mode: s.mode,
    photoOpacity: s.photoOpacity,
    activeMaskId: s.alignMaskId,
    selected: s.selected,
    startedAt: s.startedAt,
    hold: s.itemId
  }
}
