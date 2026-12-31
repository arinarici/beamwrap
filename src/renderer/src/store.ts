import { create } from 'zustand'
import { leaderOf, relink, surfaceOf } from '../../shared/align'
import { COLORS, MAX_DURATION, MIN_DURATION, isPicture, moveItemTo, ownContent, raiseLayer } from '../../shared/content'
import type { Content, Item, Place } from '../../shared/content'
import { inGroup, membersOf, ownCopy, restack, shownGroup, shownItems, tidyGroups } from '../../shared/group'
import type { Group } from '../../shared/group'
import { cellQuads, quadAspect, quadSize } from '../../shared/geometry'
import type { Pt, Quad } from '../../shared/geometry'
import { emptyHistory, record, redo, undo } from '../../shared/history'
import type { History } from '../../shared/history'
import { ADD, ERASE, KEEP, MAX_GROW, drawnOn, emptyLayers, isFilled, maskCorners, maskFrame, outline, removeSpecks, signedDistance } from '../../shared/mask'
import type { MaskLayers } from '../../shared/mask'
import type { ModelName } from '../../shared/models'
import { CENTRED, allowedStep, placeOf, withPlace, withTurn } from '../../shared/place'
import { STILL, directionOf, lampsOf, reactionAlone } from '../../shared/react'
import type { Exception, Lamp, Reaction, SoundSettings, Spot } from '../../shared/react'
import type { Relief } from '../../shared/relief'
import { corner, encloses, fillShapes, setCurved } from '../../shared/shape'
import type { PenPoint, Shape } from '../../shared/shape'
import type { Shader } from '../../shared/shader'
import { fittedSurface, followMask, movePhotoPoint, movePoint, rebuild, surfacePoints, warper } from '../../shared/surface'
import type { GridSize, PointId, Size, Surface } from '../../shared/surface'
import type { SvgDrawing } from '../../shared/svg'
import type { Click, DragPhase, GuessSize, Mode, ModelStatus, OutputStatus, Part, Scene, SoundSource } from '../../shared/types'
import { unite } from '../../shared/unite'
import type { Photo } from './lib/photo'
import { EMPTY_DOC } from './lib/project'
import type { Doc, Mask } from './lib/project'
import { preparePhoto, segment } from './lib/segment'
import { t } from './strings'

export type Step = 'photo' | 'mask' | 'align' | 'content'
export type Tool = 'add' | 'remove' | 'brush' | 'erase' | 'shape'
/** What the shape tool draws. */
export type Form = 'pen' | 'rectangle' | 'circle'

/** Listening to music. How loud it is goes past the store, because that changes with every picture. */
export interface Sound {
  source: SoundSource
  state: 'off' | 'starting' | 'on' | 'denied' | 'missing' | 'failed'
  /** The microphone took the place of this Mac's sound, which needs a newer macOS. */
  instead: boolean
  /** What there was to hear lately. It takes a while to be sure that it is nothing. */
  hears: 'waiting' | 'music' | 'nothing'
}

/** A grid that is being set up, to cut a mask into many. */
export interface Grid {
  maskId: string
  columns: number
  rows: number
  /** Between the cells, as a share of their shorter side, in percent. */
  gap: number
  /** Whether every other row is shifted by half a cell. */
  bricks: boolean
}

interface State {
  doc: Doc
  history: History<Doc>
  /** Doc as last saved or opened; anything else is unsaved. */
  savedDoc: Doc
  fileName: string | null
  step: Step
  /** Null leaves the masks alone: clicks only pick one. */
  tool: Tool | null
  form: Form
  brushSize: number
  /** Points of the outline being drawn, before it is closed. */
  draft: PenPoint[]
  /** Shape being edited, and its picked point if there is one. */
  picked: { shapeId: string; index: number | null } | null
  activeMaskId: string | null
  /** Set while a whole group is selected instead of one mask. */
  activeGroupId: string | null
  /** Groups whose masks are listed. */
  openGroups: string[]
  /** Choosing masks for a group: a new one, or the one that is changed. */
  choosing: { groupId: string | null; ids: string[] } | null
  /** Masks under the pointer in a list, to show where they are. */
  pointed: string[]
  /** In Align: edit the active mask's own alignment instead of the shared one. */
  alignMaskId: string | null
  selected: PointId | null
  mode: Mode
  photoOpacity: number
  /** Item being edited. It stays on screen until it is let go. */
  itemId: string | null
  /** Choosing what to add: into a layer, after its other items, or on top of everything. */
  adding: number | 'top' | null
  grid: Grid | null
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
  /** Something worth knowing that is no error. */
  notice: { text: string; undo?: () => void } | null
  /** Effects made from pasted code, for every project. */
  shaders: Shader[]
  /** The code being looked at: for a new effect, which may take the place of an item, or for changing one. */
  /** Whether the About window is open. */
  about: boolean
  shaderDraft: { code: string; shader: Shader | null; replaces: string | null; fileName?: string } | null
  /** Parts of the panel that are folded away. */
  folded: string[]
  /** Whether the preview of the content shows where the masks are. */
  outlines: boolean
  sound: Sound
  /** Group whose masks show for a moment which part of the music each of them follows. */
  tones: string | null
}

export const useStore = create<State>()(() => ({
  doc: EMPTY_DOC,
  history: emptyHistory<Doc>(),
  savedDoc: EMPTY_DOC,
  fileName: null,
  step: 'photo',
  tool: 'add',
  form: 'pen',
  brushSize: 40,
  draft: [],
  picked: null,
  activeMaskId: null,
  activeGroupId: null,
  openGroups: [],
  choosing: null,
  pointed: [],
  alignMaskId: null,
  selected: null,
  mode: 'align',
  photoOpacity: 0.5,
  itemId: null,
  adding: null,
  grid: null,
  startedAt: Date.now() / 1000,
  output: { open: false, displayId: null, size: { width: 1920, height: 1080 }, displays: [] },
  models: { segment: { state: 'missing' }, depth: { state: 'missing' } },
  reliefs: new Map(),
  reading: null,
  busy: null,
  pending: null,
  error: null,
  notice: null,
  shaders: [],
  about: false,
  shaderDraft: null,
  folded: JSON.parse(localStorage.getItem('folded') ?? '[]') as string[],
  outlines: localStorage.getItem('outlines') !== 'off',
  sound: { source: 'mac', state: 'off', instead: false, hears: 'waiting' },
  tones: null
}))

const get = useStore.getState
export const set = useStore.setState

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

/** Runs on every step of a drag, while the masks rarely change: remembers recent answers. */
function quadOf(compute: (outlines: Pt[][]) => Quad | null): (masks: Mask[]) => Quad | null {
  const own = cached((m) => compute([maskOutline(m)]))
  const recent: { outlines: Pt[][]; quad: Quad | null }[] = []
  return (masks) => {
    if (masks.length === 1) return own(masks[0].layers)
    const outlines = masks.map((m) => maskOutline(m.layers))
    const known = recent.find(
      // Their order says who is in front, not where the corners are.
      (r) => r.outlines.length === outlines.length && outlines.every((o) => r.outlines.includes(o)) && r.outlines.every((o) => outlines.includes(o))
    )
    if (known) return known.quad
    const quad = compute(outlines)
    recent.unshift({ outlines, quad })
    recent.length = Math.min(recent.length, 16)
    return quad
  }
}

/** Where the points on the wall go. */
const cornersOf = quadOf(maskCorners)
/** Where content goes, and what is cut into parts. */
const frameOf = quadOf(maskFrame)

export const distanceField = cached(signedDistance)

// ---- Document changes ----

/** Keeps the alignment points on the corners of the masks they move. Gives back the same document when they already are. */
function refit(doc: Doc, output: Size): Doc {
  if (!doc.photo) return doc
  const follow = (s: Surface, masks: Mask[]): Surface => {
    const corners = cornersOf(masks)
    return corners ? followMask(s, corners) : s
  }
  // Until something is aligned, the photo stays centred on the projector.
  const base = doc.shared?.touched ? doc.shared : fittedSurface(doc.photo, output)
  const shared = follow(base, doc.masks.filter((m) => !leaderOf(m, doc.masks)))
  const masks = doc.masks.map((m) => {
    if (!m.own) return m
    const own = follow(m.own, doc.masks.filter((f) => leaderOf(f, doc.masks) === m))
    return own === m.own ? m : { ...m, own }
  })
  const isSame = JSON.stringify(shared) === JSON.stringify(doc.shared) && masks.every((m, i) => m === doc.masks[i])
  return isSame ? doc : { ...doc, shared, masks }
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
  const linked = tidyGroups({ ...edited, masks: link(doc.masks, edited.masks) })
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
  const { activeMaskId, activeGroupId, alignMaskId, itemId, step, output } = get()
  const has = (id: string | null): boolean => doc.masks.some((m) => m.id === id)
  const group = doc.groups.find((g) => g.id === activeGroupId)
  set({
    history,
    doc: refit(doc, output.size),
    activeMaskId: group ? null : has(activeMaskId) ? activeMaskId : (doc.masks.at(-1)?.id ?? null),
    activeGroupId: group?.id ?? null,
    choosing: null,
    notice: null,
    alignMaskId: doc.masks.find((m) => m.id === alignMaskId)?.own ? alignMaskId : null,
    selected: null,
    picked: null,
    itemId: ownerOf(itemId, doc) ? itemId : null,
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
    activeMaskId: firstMask(doc)?.id ?? null,
    activeGroupId: null,
    openGroups: [],
    choosing: null,
    pointed: [],
    notice: null,
    alignMaskId: null,
    selected: null,
    picked: null,
    draft: [],
    pending: null,
    mode: 'align'
  })
  if (!doc.photo) goTo('photo')
  else if ([...doc.masks, ...doc.groups].some((m) => m.items.length)) goTo('content')
  else goTo(doc.masks.length && doc.shared?.touched ? 'align' : 'mask')
}

export function setPhoto(photo: Photo): void {
  cancelSegment()
  change(null, () => ({ ...EMPTY_DOC, photo }))
  set({ step: 'mask', tool: 'add', activeMaskId: null, activeGroupId: null, alignMaskId: null, selected: null, choosing: null })
}

export function setOutput(output: OutputStatus): void {
  const { doc, savedDoc } = get()
  const fitted = refit(doc, output.size)
  // Fitting the photo to another projector is not a change to save.
  set({ output, doc: fitted, savedDoc: doc === savedDoc ? fitted : savedDoc })
}

// ---- Selecting ----

/** The first mask in the list that shows. */
const firstMask = (doc: Doc): Mask | undefined => doc.masks.findLast((m) => m.visible) ?? doc.masks.at(-1)

/** Selects a mask, and makes sure it can be seen in the list. */
export function selectMask(id: string | null): void {
  const group = get().doc.masks.find((m) => m.id === id)?.group
  const { openGroups } = get()
  set({
    activeMaskId: id,
    activeGroupId: null,
    grid: null,
    openGroups: group && !openGroups.includes(group) ? [...openGroups, group] : openGroups
  })
}

export function selectGroup(id: string): void {
  set({ activeMaskId: null, activeGroupId: id, grid: null })
}

export function toggleGroup(id: string): void {
  const { openGroups } = get()
  set({ openGroups: openGroups.includes(id) ? openGroups.filter((g) => g !== id) : [...openGroups, id] })
}

export function toggleFold(id: string): void {
  const { folded } = get()
  const next = folded.includes(id) ? folded.filter((f) => f !== id) : [...folded, id]
  localStorage.setItem('folded', JSON.stringify(next))
  set({ folded: next })
}

export function toggleOutlines(): void {
  const outlines = !get().outlines
  localStorage.setItem('outlines', outlines ? 'on' : 'off')
  set({ outlines })
}

// ---- Masks ----

function freeName(name: (n: number) => string, used: { name: string }[]): string {
  let n = 1
  while (used.some((u) => u.name === name(n))) n++
  return name(n)
}

function newMask(photo: Size, name: string, color: string): Mask {
  return {
    id: crypto.randomUUID(),
    name,
    color,
    visible: true,
    grow: 0,
    feather: 0,
    clicks: [],
    guess: 'auto',
    shapes: [],
    own: null,
    follows: null,
    group: null,
    items: [],
    part: null,
    through: false,
    reaction: STILL,
    exception: null,
    layers: emptyLayers(photo.width, photo.height)
  }
}

export function addMask(): string | null {
  const { photo, masks } = get().doc
  if (!photo) return null
  const mask = newMask(photo, freeName(t.mask.name, masks), freeColor(masks.map((m) => m.color)))
  change(null, (d) => ({ ...d, masks: [...d.masks, mask] }))
  selectMask(mask.id)
  return mask.id
}

/** Moves a mask or a group in the list, where higher up is further in front. Called again and again during a drag. */
export function moveMasks(ids: string[], place: number): void {
  const masks = restack(get().doc.masks, ids, place)
  if (masks !== get().doc.masks) change('drag-masks', (d) => ({ ...d, masks }))
}

/** Puts a copy right in front of a mask or a group. It moves with the original, and starts out showing the same. */
export function duplicateMasks(ids: string[], group: Group | null): void {
  const { masks, groups } = get().doc
  const originals = masks.filter((m) => ids.includes(m.id))
  const last = originals.at(-1)
  if (!last) return
  const fresh = <T extends { id: string }>(list: T[]): T[] => list.map((o) => ({ ...o, id: crypto.randomUUID() }))
  const free = (name: string, used: { name: string }[]): string => freeName((n) => t.mask.copy(name, n), used)
  const colors = masks.map((m) => m.color)
  const twin = group && { ...group, id: crypto.randomUUID(), name: free(group.name, groups), items: fresh(group.items) }
  const copies = originals.map((m): Mask => {
    const color = freeColor(colors)
    colors.push(color)
    return {
      ...m, id: crypto.randomUUID(), name: twin ? m.name : free(m.name, masks), color, group: twin?.id ?? m.group,
      own: null, follows: m.own ? m.id : m.follows, shapes: fresh(m.shapes), items: fresh(m.items),
      // Merging the parts of a split mask back leaves the copy alone.
      part: null
    }
  })
  cancelSegment()
  change(null, (d) => ({
    ...d,
    masks: d.masks.flatMap((m) => (m.id === last.id ? [m, ...copies] : [m])),
    groups: twin ? [...d.groups, twin] : d.groups
  }))
  if (twin) selectGroup(twin.id)
  else selectMask(copies[0].id)
  set({ picked: null, draft: [] })
}

export function removeMasks(ids: string[]): void {
  cancelSegment()
  change(null, (d) => ({ ...d, masks: d.masks.filter((m) => !ids.includes(m.id)) }))
  const { activeMaskId, activeGroupId, alignMaskId, doc } = get()
  const lost = activeGroupId ? !doc.groups.some((g) => g.id === activeGroupId) : ids.includes(activeMaskId ?? '')
  if (lost) selectMask(doc.masks.at(-1)?.id ?? null)
  if (ids.includes(alignMaskId ?? '')) set({ alignMaskId: null, selected: null })
  set({ pointed: [] })
}

/** Changes several masks at once, such as those of a group. */
export function patchMasks(ids: string[], key: string | null, patch: Partial<Mask>): void {
  change(key && `${key}:${ids[0]}`, (d) => ({ ...d, masks: d.masks.map((m) => (ids.includes(m.id) ? { ...m, ...patch } : m)) }))
}

/**
 * Makes a mask of every outline in a drawing, and a group of every group.
 * They move with whatever they were drawn on. A mask that only served to line
 * things up would now cover them with its color, so it is hidden.
 */
export function addOutlines(drawing: SvgDrawing, title: string | null): boolean {
  const { photo, masks, groups } = get().doc
  if (!photo) return false
  const { width, height } = photo
  const made = new Map<object, Group>()
  const groupFor = (key: object, name: string | null): Group => {
    if (!made.has(key)) {
      const used = [...groups, ...made.values()]
      made.set(key, { id: crypto.randomUUID(), name: name ?? freeName(t.group.name, used), items: [], whole: false, reaction: STILL })
    }
    return made.get(key)!
  }
  // A long list of single masks is hard to handle, so without any groups they form one.
  const all = drawing.outlines.some((o) => o.group) || drawing.outlines.length < 2 ? null : { name: title }
  const added: Mask[] = []
  const drawnOver = new Map<Mask, number>()
  for (const outline of drawing.outlines) {
    const shape = (points: PenPoint[]): Shape => ({ id: crypto.randomUUID(), points })
    const shapes = outline.points.map(shape)
    const before = [...masks, ...added]
    const mask = newMask(photo, outline.name ?? freeName(t.mask.name, before), freeColor(before.map((m) => m.color)))
    const layers = { ...mask.layers, shapes: fillShapes(shapes, width, height) }
    if (outline.holes.length) layers.edits = fillShapes(outline.holes.map(shape), width, height).map((v) => (v ? ERASE : KEEP))
    // Drawn beyond the photo.
    if (!maskOutline(layers).length) continue
    const object = drawnOn(layers, masks)
    if (object) drawnOver.set(object, (drawnOver.get(object) ?? 0) + 1)
    const group = outline.group ?? all
    added.push({
      ...mask, shapes, layers,
      group: group && groupFor(group, group.name).id,
      follows: object && (leaderOf(object, masks)?.id ?? null)
    })
  }
  if (!added.length) return false
  const guides = masks.filter((m) => m.visible && !m.items.length && !m.group && (drawnOver.get(m) ?? 0) >= added.length / 2)
  cancelSegment()
  change(null, (d) => ({
    ...d,
    masks: [...d.masks.map((m) => (guides.includes(m) ? { ...m, visible: false } : m)), ...added],
    groups: [...d.groups, ...made.values()]
  }))
  goTo('mask')
  set({ tool: null, choosing: null })
  const [first] = get().doc.groups.filter((g) => [...made.values()].some((n) => n.id === g.id))
  if (first) selectGroup(first.id)
  else selectMask(added[0].id)
  set({
    notice: { text: [
      t.svg.added(added.length, get().doc.groups.length - groups.length),
      ...guides.map((m) => t.svg.guide(m.name)),
      ...(drawing.fits ? [] : [t.svg.stretched(width, height)])
    ].join(' ') }
  })
  return true
}

// ---- Groups ----

/** Starts choosing masks for a new group, or for one that exists. */
export function chooseMasks(groupId: string | null): void {
  const { doc, activeMaskId } = get()
  const ids = groupId ? membersOf(groupId, doc.masks).map((m) => m.id) : activeMaskId ? [activeMaskId] : []
  set({ choosing: { groupId, ids }, tool: null })
}

/** Adds masks to the choice, or takes them out when all of them were in it. */
export function toggleChoice(ids: string[]): void {
  const { choosing } = get()
  if (!choosing) return
  const all = ids.every((id) => choosing.ids.includes(id))
  const rest = choosing.ids.filter((id) => !ids.includes(id))
  set({ choosing: { ...choosing, ids: all ? rest : [...rest, ...ids] } })
}

export function finishChoice(): void {
  const { choosing } = get()
  set({ choosing: null })
  if (!choosing || choosing.ids.length < 2) return
  const id = choosing.groupId ?? crypto.randomUUID()
  change(null, (d) => {
    const groups = choosing.groupId ? d.groups : [...d.groups, { id, name: freeName(t.group.name, d.groups), items: [], whole: false, reaction: STILL }]
    return inGroup({ ...d, groups }, id, choosing.ids)
  })
  selectGroup(id)
}

export function patchGroup(id: string, key: string | null, patch: Partial<Group>): void {
  change(key && `${key}:${id}`, (d) => ({ ...d, groups: d.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }))
}

/** Its masks stay, and go on showing what they show. */
export function ungroup(id: string): void {
  const [first] = membersOf(id, get().doc.masks)
  change(null, (d) => inGroup(d, id, []))
  selectMask(first?.id ?? null)
}

/** Lets a mask show something else than its group, starting from what it shows now. */
export function leaveContent(maskId: string): void {
  change(null, (d) => editMask(maskId, (m) => ({ ...m, items: ownCopy(m, d) }))(d))
  pickMask(maskId)
}

/** Back to showing what the group shows. */
export function joinContent(maskIds: string[]): void {
  change(null, (d) => ({ ...d, masks: d.masks.map((m) => (maskIds.includes(m.id) && m.items.length ? { ...m, items: [] } : m)) }))
  const { activeMaskId } = get()
  if (activeMaskId) pickMask(activeMaskId)
}

const isPlain = (m: Mask): boolean => !m.layers.auto.includes(1) && m.layers.edits.every((v) => v === KEEP)

/**
 * Makes `keep` cover the others as well. Drawn shapes become one outline
 * wherever they touch, which stays editable; anything else becomes brush work,
 * which later clicks leave alone. It goes on showing what it showed, or if that
 * is nothing, what the others showed.
 */
function join(keep: Mask, others: Mask[], patch: Partial<Mask>): void {
  const all = [keep, ...others]
  const { width, height } = keep.layers
  const blank = emptyLayers(width, height)
  const drawn = all.every(isPlain) ? unite(all.flatMap((m) => m.shapes.map((s) => s.points)), width, height) : []
  const shapes = drawn.map((points): Shape => ({ id: crypto.randomUUID(), points }))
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
  const { of, name, color, outline: drawn, parent, grow = keep.grow } = keep.part
  const others = masks.filter((m) => m !== keep && isPartOf(m, of))
  const patch: Partial<Mask> = { name, color, part: parent, grow }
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

/** Draws on the active mask. If that takes a new mask, one undo takes back both. */
function drawOnMask(edit: (m: Mask) => Mask): boolean {
  const { doc, history } = get()
  const mask = maskToEdit()
  if (!mask) return false
  change(null, editMask(mask.id, (m) => ({ ...edit(m), visible: true })))
  if (!doc.masks.includes(mask)) set({ history: record(history, doc) })
  return true
}

export function editLayers(edit: (layers: MaskLayers, mask: Mask) => MaskLayers): void {
  drawOnMask((m) => ({ ...m, layers: edit(m.layers, m) }))
}

export function clearMask(id: string): void {
  cancelSegment()
  change(
    null,
    editMask(id, (m) => ({ ...m, clicks: [], shapes: [], grow: 0, feather: 0, layers: emptyLayers(m.layers.width, m.layers.height) }))
  )
}

// ---- Shapes ----

function withShapes(m: Mask, shapes: Shape[]): Mask {
  const { width, height } = m.layers
  return { ...m, visible: true, shapes, layers: { ...m.layers, shapes: fillShapes(shapes, width, height) } }
}

const shapeOwner = (shapeId: string): Mask | undefined =>
  get().doc.masks.find((m) => m.shapes.some((s) => s.id === shapeId))

export function closeDraft(): void {
  const { draft } = get()
  set({ draft: [] })
  if (encloses(draft)) addShape(draft)
}

/** Adds a finished outline to the active mask, or to a new one if there is none. */
export function addShape(points: PenPoint[]): void {
  const shape: Shape = { id: crypto.randomUUID(), points }
  if (drawOnMask((m) => withShapes(m, [...m.shapes, shape]))) set({ picked: { shapeId: shape.id, index: null } })
}

/** Stores edited points. A shape left with no area is removed. */
export function setShapePoints(shapeId: string, points: PenPoint[]): void {
  const mask = shapeOwner(shapeId)
  if (!mask) return
  const keep = encloses(points)
  const shapes = mask.shapes.flatMap((s) => (s.id !== shapeId ? [s] : keep ? [{ ...s, points }] : []))
  change(null, editMask(mask.id, (m) => withShapes(m, shapes)))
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
  if (own) change(null, (d) => (d.shared ? editMask(own.id, (m) => ({ ...m, own: ownFrom(d.shared!, [m]) }))(d) : d))
  else change(null, (d) => (d.photo ? { ...d, shared: fittedSurface(d.photo, output.size) } : d))
  set({ selected: null })
}

/** The same position on the wall, with points around these masks only. */
const ownFrom = (s: Surface, masks: Mask[]): Surface => ({
  ...rebuild(s, cornersOf(masks) ?? s.src, s.grid), touched: true, manual: false
})

/** Lets masks move by themselves, together. They start where the first of them already is. */
export function alignAlone(ids: string[]): void {
  const { doc } = get()
  const masks = doc.masks.filter((m) => ids.includes(m.id))
  const lead = masks.find((m) => m.own) ?? masks[0]
  const surface = lead && surfaceOf(lead, doc)
  if (!surface) return
  if (masks.some((m) => leaderOf(m, doc.masks) !== lead)) {
    const own = lead.own ?? ownFrom(surface, masks)
    const align = (m: Mask): Mask => (m.id === lead.id ? { ...m, own, follows: null } : { ...m, own: null, follows: lead.id })
    change(null, (d) => ({ ...d, masks: d.masks.map((m) => (ids.includes(m.id) ? align(m) : m)) }))
  }
  set({ alignMaskId: lead.id, selected: null })
}

/** Lets masks move with another one that has its own alignment, or with everything. */
export function alignWith(ids: string[], leader: string | null): void {
  const moves = (m: Mask): boolean => ids.includes(m.id) && m.id !== leader && (!!m.own || m.follows !== leader)
  if (get().doc.masks.some(moves))
    change(null, (d) => ({ ...d, masks: d.masks.map((m) => (moves(m) ? { ...m, own: null, follows: leader } : m)) }))
  set({ alignMaskId: leader, selected: null })
}

// ---- Content ----

/** What content belongs to: a mask, or a group for all its masks. */
export type Owner = Mask | Group

export const isGroup = (o: Owner): o is Group => !('layers' in o)

/** What content goes to now. */
export function currentOwner({ doc, activeMaskId, activeGroupId }: Pick<State, 'doc' | 'activeMaskId' | 'activeGroupId'>): Owner | undefined {
  return doc.groups.find((g) => g.id === activeGroupId) ?? doc.masks.find((m) => m.id === activeMaskId) ?? firstMask(doc)
}

const ownerOf = (itemId: string | null, doc = get().doc): Owner | undefined =>
  [...doc.groups, ...doc.masks].find((o) => o.items.some((i) => i.id === itemId))

function editItems(ownerId: string, edit: (items: Item[]) => Item[]): (doc: Doc) => Doc {
  const apply = <O extends Owner>(o: O): O => (o.id === ownerId ? { ...o, items: edit(o.items) } : o)
  return (doc) => ({ ...doc, masks: doc.masks.map(apply), groups: doc.groups.map(apply) })
}

const now = (): number => Date.now() / 1000

/** Moves between steps. The projector follows: guides while aligning, the show while adding content. */
export function goTo(step: Step): void {
  set({ step, selected: null, adding: null, grid: null, itemId: null, choosing: null, pointed: [], notice: null })
  if (step === 'align') {
    const { doc, alignMaskId } = get()
    const first = firstMask(doc)
    // Points that move nothing are no use to start with.
    const unused = !!first && doc.masks.every((m) => leaderOf(m, doc.masks))
    set({ mode: 'align', alignMaskId: alignMaskId ?? (unused ? leaderOf(first, doc.masks)!.id : null) })
  }
  if (step !== 'content') return
  set({ mode: 'show', startedAt: now() })
  const owner = currentOwner(get())
  if (owner) pickOwner(owner.id)
}

/** Selects a mask or group for its content. A single item opens straight away. */
function pickOwner(id: string): void {
  const { doc } = get()
  const group = doc.groups.find((g) => g.id === id)
  const { items } = group ?? doc.masks.find((m) => m.id === id) ?? { items: [] }
  if (group) selectGroup(id)
  else selectMask(id)
  set({ adding: null, itemId: items.length === 1 ? items[0].id : null })
}

export const pickMask = pickOwner
export const pickGroup = pickOwner

export function pickItem(id: string): void {
  const owner = ownerOf(id)
  if (!owner) return
  if (isGroup(owner)) selectGroup(owner.id)
  else selectMask(owner.id)
  set({ itemId: id, adding: null })
}

/** Lets go of the item being edited and plays every mask from the start. */
export function playAll(): void {
  set({ itemId: null, adding: null, mode: 'show', startedAt: now() })
}

interface AddOptions {
  duration?: number
  image?: Photo
  shader?: Shader
  /** Where to put it. Otherwise whatever the user chose with the Add buttons. */
  layer?: number | 'top'
}

/** Goes after the items of its layer, or in a new layer on top. */
export function addItem(content: Content, options: AddOptions = {}): void {
  const { adding } = get()
  const owner = currentOwner(get())
  if (!owner) return
  const layers = owner.items.map((i) => i.layer)
  const wanted = options.layer ?? adding ?? Math.min(...layers, Infinity)
  const layer = !layers.length ? 0 : wanted === 'top' ? Math.max(...layers) + 1 : wanted
  const duration = Math.min(Math.max(Math.round(options.duration ?? 10), MIN_DURATION), MAX_DURATION)
  // On top of something else a picture starts small, so that what is below stays in view.
  const small = wanted === 'top' && layers.length > 0
  // After a picture that was given a place in a layout, the next one takes over that place.
  const before = owner.items.filter((i) => i.layer === layer).map((i) => i.content).filter(isPicture).at(-1)
  const place = small ? { ...CENTRED, zoom: 0.5 } : before?.fit === 'fit' ? before.place : undefined
  const placed: Content = isPicture(content) && !content.place && place ? { ...content, fit: 'fit', place } : content
  const item: Item = { id: crypto.randomUUID(), content: placed, duration, transition: 'fade', layer }
  change(null, (d) => {
    const added = editItems(owner.id, (items) => [...items, item])(d)
    // The first thing given to a group goes to all its masks, whatever they showed before.
    const seen = (m: Mask): Mask =>
      m.id === owner.id ? { ...m, visible: true } : m.group === owner.id && !layers.length ? { ...m, visible: true, items: [] } : m
    const next = { ...added, masks: added.masks.map(seen) }
    const { image, shader } = options
    if (shader) return { ...next, shaders: { ...next.shaders, [shader.id]: shader } }
    return image && content.kind === 'image' ? { ...next, images: { ...next.images, [content.imageId]: image } } : next
  })
  pickItem(item.id)
  set({ startedAt: now() })
}

/** Shows a pasted shader: in a new item, instead of what an item shows, or in every place that has it already. */
export function putShader(shader: Shader, where: string | null | 'everywhere'): void {
  const { shaders } = get().doc
  if (where === 'everywhere') {
    if (shaders[shader.id]) change(null, (d) => ({ ...d, shaders: { ...d.shaders, [shader.id]: shader } }))
    return
  }
  // This project may have an older version of it, which stays as it is.
  const old = shaders[shader.id]
  const mine = old && old.code !== shader.code ? { ...shader, id: crypto.randomUUID() } : shader
  const owner = ownerOf(where)
  const before = findItem(where)?.content
  if (!owner || !before) return addItem(ownContent(mine), { shader: mine })
  const kept = before.kind === 'effect' || before.kind === 'shader' ? { speed: before.speed, intensity: before.intensity, size: before.size, turn: before.turn } : {}
  const put = editItems(owner.id, (items) => items.map((i) => (i.id === where ? { ...i, content: { ...ownContent(mine), ...kept } } : i)))
  change(null, (d) => ({ ...put(d), shaders: { ...d.shaders, [mine.id]: mine } }))
}

export function patchItem(id: string, key: string | null, patch: Partial<Item>): void {
  const owner = ownerOf(id)
  if (owner) change(key && `${key}:${id}`, editItems(owner.id, (items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i))))
}

export function replaceImage(itemId: string, content: Extract<Content, { kind: 'image' }>, image: Photo): void {
  const owner = ownerOf(itemId)
  if (!owner) return
  const put = editItems(owner.id, (items) => items.map((i) => (i.id === itemId ? { ...i, content } : i)))
  change(null, (d) => ({ ...put(d), images: { ...d.images, [content.imageId]: image } }))
}

export function removeItem(id: string): void {
  const owner = ownerOf(id)
  if (!owner) return
  change(null, editItems(owner.id, (items) => items.filter((i) => i.id !== id)))
  pickOwner(owner.id)
}

export const findItem = (id: string | null): Item | undefined => ownerOf(id)?.items.find((i) => i.id === id)

/** Called again and again during a drag, which counts as one change until `endDrag`. */
export function moveItem(id: string, layer: number, index: number): void {
  const owner = ownerOf(id)
  if (!owner) return
  const items = moveItemTo(owner.items, id, layer, index)
  if (items !== owner.items) change(`drag-item:${owner.id}`, editItems(owner.id, () => items))
}

export function raiseRow(ownerId: string, layer: number): void {
  change(null, editItems(ownerId, (items) => raiseLayer(items, layer)))
}

/** Width over height of the mask, or the masks, that an item is on. */
export function aspectOf(itemId: string | null): number {
  const frame = currentScene(get()).masks.find((m) => m.items.some((i) => i.id === itemId))?.frame
  return frame ? quadAspect(frame) : 1
}

/** For pictures, text and games. */
export function placeItem(id: string, key: string | null, place: Place): void {
  const content = findItem(id)?.content
  if (content) patchItem(id, key, { content: withPlace(content, place) })
}

export function turnItem(id: string, key: string | null, turn: number): void {
  const content = findItem(id)?.content
  if (content) patchItem(id, key, { content: withTurn(content, turn) })
}

/** Moves the picture, text or game being edited by about `dx`, `dy` screen pixels. */
export function nudgeItem(dx: number, dy: number): boolean {
  const { itemId } = get()
  const content = findItem(itemId)?.content
  const from = content && placeOf(content, aspectOf(itemId))
  if (!itemId || !from) return false
  const by = allowedStep(content, 1, { x: dx / 1000, y: dy / 1000 })
  placeItem(itemId, 'nudge', { ...from, x: from.x + by.x, y: from.y + by.y })
  return true
}

/** The shape of a mask that is nothing but four plain corners. */
function fourCorners(mask: Mask): Shape | null {
  const [shape] = mask.shapes
  const straight = mask.shapes.length === 1 && shape.points.length === 4 && shape.points.every((p) => !p.in && !p.out)
  return straight && isPlain(mask) ? shape : null
}

/** How far the outer cells reach past a mask's corners, so that no part of a mask with another shape is left out. */
const outsetOf = (mask: Mask): number => (fourCorners(mask) ? 0 : 0.25)

/** Cuts a mask along cells. */
function cut(mask: Mask, cells: Quad[], from: Partial<Part>, more: (i: number) => Partial<Mask>): Mask[] {
  const { width, height } = mask.layers
  // Four plain corners give parts that can still be edited as shapes. Anything else is cut pixel by pixel.
  const plain = fourCorners(mask)
  const blank = emptyLayers(width, height)
  const filled = plain ? null : blank.edits.map((_, i) => (isFilled(mask.layers, i) ? 1 : 0))
  const part: Part = { of: crypto.randomUUID(), name: mask.name, color: mask.color, outline: plain, parent: mask.part, ...from }
  const used = get().doc.masks.map((m) => m.color)
  const parts = cells.map((quad, i): Mask => {
    const shape: Shape = { id: crypto.randomUUID(), points: quad.map(corner) }
    const cell = fillShapes([shape], width, height)
    if (filled) for (let k = 0; k < cell.length; k++) cell[k] = cell[k] && filled[k] ? ADD : KEEP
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
      layers: plain ? { ...blank, shapes: cell } : { ...blank, edits: cell },
      ...more(i)
    }
  })
  const usable = parts.filter((p) => cornersOf([p]))
  const [lead] = usable
  // Parts of a mask with its own alignment go on moving together, and so does whatever followed it.
  if (mask.own) for (const p of usable) if (p !== lead) Object.assign(p, { own: null, follows: lead.id })
  return usable
}

/** Puts the parts of a mask in its place, the first one first in the list. */
function replaceMask(id: string, parts: Mask[], group: Group[] = []): void {
  const [lead] = parts
  cancelSegment()
  change(null, (d) => ({
    ...d,
    masks: d.masks.flatMap((m) => (m.id === id ? parts.toReversed() : [m.follows === id ? { ...m, follows: lead.id } : m])),
    groups: [...d.groups, ...group]
  }))
  if (get().alignMaskId === id) set({ alignMaskId: lead.id, selected: null })
}

/**
 * Cuts a mask into parts that each show their own content. The cuts follow
 * the surface's perspective. The first part keeps what the mask showed.
 */
export function splitMask(id: string, columns: number, rows: number): void {
  const mask = get().doc.masks.find((m) => m.id === id)
  const frame = mask && frameOf([mask])
  if (!mask || !frame) return
  const parts = cut(mask, cellQuads(frame, columns, rows, outsetOf(mask)), {}, (i) => ({ items: i ? [] : mask.items }))
  replaceMask(id, parts)
  // On to the part that still needs content.
  pickMask((parts.find((p) => !p.items.length) ?? parts[0]).id)
}

// ---- Grid ----

/** An equalizer of this many masks still ran at full speed. */
export const MAX_CELLS = 200
export const MAX_LINES = 40
export const MAX_GAP = 60

/** Starts setting up a grid, with cells that are about square. */
export function openGrid(id: string): void {
  const mask = get().doc.masks.find((m) => m.id === id)
  const frame = mask && frameOf([mask])
  if (!frame) return
  const aspect = quadAspect(frame)
  const along = Math.min(Math.max(Math.round(4 * Math.max(aspect, 1 / aspect)), 4), 12)
  selectMask(id)
  // Nothing is being edited meanwhile, or the Delete key would remove it.
  set({ adding: null, itemId: null, grid: { maskId: id, columns: aspect < 1 ? 4 : along, rows: aspect < 1 ? along : 4, gap: 10, bricks: false } })
}

/** The cells of a grid, in the photo, and how far each one is shrunk for the gap. */
export function cellsOf(mask: Mask, { columns, rows, gap, bricks }: Grid): { quad: Quad; by: number }[] {
  const frame = frameOf([mask])
  if (!frame) return []
  const quads = cellQuads(frame, columns, rows, outsetOf(mask), bricks)
  return cellQuads(frame, columns, rows, 0, bricks).map((cell, i) => {
    const { width, height } = quadSize(cell)
    return { quad: quads[i], by: Math.min(Math.round((Math.min(width, height) * gap) / 20) / 10, MAX_GROW) }
  })
}

/** Cuts a mask into the grid that was set up. Together the cells go on showing what the mask showed. */
export function makeGrid(): void {
  const { doc, grid } = get()
  const mask = doc.masks.find((m) => m.id === grid?.maskId)
  if (!grid || !mask) return
  const cells = cellsOf(mask, grid)
  if (cells.length < 2 || cells.length > MAX_CELLS) return
  const before = doc.groups.find((g) => g.id === mask.group)
  const group: Group = {
    id: crypto.randomUUID(), name: t.grid.group(mask.name), items: ownCopy(mask, doc), whole: true,
    reaction: before ? reactionAlone(mask, before.reaction) : mask.reaction
  }
  // The gap is only a shrunken edge, so it can be changed later, and goes when the parts are merged.
  const parts = cut(
    mask,
    cells.map((c) => c.quad),
    { grow: mask.grow },
    (i) => ({ items: [], group: group.id, reaction: STILL, exception: null, grow: Math.min(mask.grow, 0 - cells[i].by) })
  )
  replaceMask(mask.id, parts, [group])
  set({ picked: null })
  pickGroup(group.id)
}

/** Whether every shape of a mask could be a mask of its own. */
export const hasSeveral = (m: Mask): boolean => m.shapes.length > 1 && isPlain(m)

/** Makes a mask of every shape, for an equalizer. Together they go on showing what they showed as one. */
export function splitShapes(id: string): void {
  const { masks, groups } = get().doc
  const mask = masks.find((m) => m.id === id)
  if (!mask || !hasSeveral(mask)) return
  const { width, height } = mask.layers
  const used = masks.map((m) => m.color)
  const part: Part = { of: crypto.randomUUID(), name: mask.name, color: mask.color, outline: null, parent: mask.part }
  const group: Group = {
    id: crypto.randomUUID(), name: freeName(t.group.name, groups), items: mask.items, whole: true,
    reaction: { ...mask.reaction, mode: 'equalizer' }
  }
  const pieces = mask.shapes.map((shape, i): Mask => {
    const color = i ? freeColor(used) : mask.color
    used.push(color)
    return {
      ...mask, id: crypto.randomUUID(), name: `${mask.name}.${i + 1}`, color, part, clicks: [], guess: 'auto',
      shapes: [shape], items: [], group: group.id, reaction: STILL, exception: null,
      layers: { ...emptyLayers(width, height), shapes: fillShapes([shape], width, height) }
    }
  })
  const [lead, ...others] = pieces
  if (mask.own) for (const p of others) Object.assign(p, { own: null, follows: lead.id })
  replaceMask(id, pieces, [group])
  set({ picked: null })
  pickGroup(group.id)
  showTones(group.id)
}

// ---- Music ----

let tonesTimer = 0

function showTones(groupId: string): void {
  const group = get().doc.groups.find((g) => g.id === groupId)
  clearTimeout(tonesTimer)
  set({ tones: group?.reaction.mode === 'equalizer' ? groupId : null })
  tonesTimer = window.setTimeout(() => set({ tones: null }), 2500)
}

/** Says how a mask or a group follows the music. A group's choice of what to do goes for all its masks. */
export function setReaction(owner: Owner, key: string | null, patch: Partial<Reaction>): void {
  const reaction = { ...owner.reaction, ...patch }
  if (!isGroup(owner)) return patchMask(owner.id, key, { reaction })
  change(key && `${key}:${owner.id}`, (d) => ({
    ...d,
    groups: d.groups.map((g) => (g.id === owner.id ? { ...g, reaction } : g)),
    masks: patch.mode ? d.masks.map((m) => (m.group === owner.id && m.reaction.mode !== 'off' ? { ...m, reaction: STILL } : m)) : d.masks
  }))
  showTones(owner.id)
}

/** Sets a mask apart from how its group follows the music. */
export function setException(mask: Mask, key: string | null, exception: Exception): void {
  patchMask(mask.id, key, { exception })
  if (mask.group) showTones(mask.group)
}

export function patchSound(patch: Partial<SoundSettings>): void {
  change(`sound-${Object.keys(patch).join()}`, (d) => ({ ...d, sound: { ...d.sound, ...patch } }))
}

/** Where a mask is on the projector, in pixels. */
function spotter({ masks, shared }: Doc, { width, height }: Size): (m: Mask) => Spot | null {
  const warpers = new Map<Surface, ReturnType<typeof warper>>()
  return (m) => {
    const corners = cornersOf([m])
    const surface = surfaceOf(m, { masks, shared })
    if (!corners || !surface) return null
    if (!warpers.has(surface)) warpers.set(surface, warper(surface))
    const at = corners.map(warpers.get(surface)!.point)
    const [xs, ys] = [at.map((p) => p.x * width), at.map((p) => p.y * height)]
    const span = (list: number[]): number => Math.max(...list) - Math.min(...list)
    const middle = (list: number[]): number => list.reduce((sum, v) => sum + v, 0) / list.length
    const spot = { x: middle(xs), y: middle(ys), width: span(xs), height: span(ys) }
    return Object.values(spot).every(Number.isFinite) ? spot : null
  }
}

/** Asked for with every change on screen, while the masks rarely move. */
let lit: { doc: Doc; size: Size; lamps: Map<string, Lamp> } | null = null

function lampsIn({ doc, output: { size } }: Pick<State, 'doc' | 'output'>): Map<string, Lamp> {
  if (lit?.doc !== doc || lit.size !== size) lit = { doc, size, lamps: lampsOf(doc.masks, doc.groups, spotter(doc, size)) }
  return lit.lamps
}

/** What an equalizer does now, also where nobody chose. */
export function equalizerOf(group: Group, { doc, output }: Pick<State, 'doc' | 'output'>): ReturnType<typeof directionOf> {
  const spotOf = spotter(doc, output.size)
  return directionOf(group.reaction, membersOf(group.id, doc.masks).flatMap((m) => spotOf(m) ?? []))
}

export function toggleMode(): void {
  set((s) => ({ mode: s.mode === 'align' ? 'show' : 'align' }))
}

export function currentScene(s: State): Scene {
  const lamps = lampsIn(s)
  return {
    photo: s.doc.photo && { width: s.doc.photo.width, height: s.doc.photo.height },
    masks: s.doc.masks.map((m) => {
      const { layers: _layers, ...info } = m
      const across = shownGroup(m, s.doc.groups)?.whole ? membersOf(m.group!, s.doc.masks) : [m]
      return { ...info, items: shownItems(m, s.doc), frame: frameOf(across), lamp: lamps.get(m.id) ?? null }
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
