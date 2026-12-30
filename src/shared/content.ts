/** What a mask shows, and when. No DOM, no state. */

import { sourceOf } from './shader'
import type { ParamValue, Shader } from './shader'

/** The built-in effects, in the order and under the headings they have in the panel. */
export const KINDS = {
  light: ['waves', 'sweep', 'edge', 'pulse', 'lasers'],
  nature: ['aurora'],
  patterns: ['flow', 'lava', 'grid', 'dots', 'kaleidoscope', 'spiral', 'tunnel', 'code'],
  party: ['fireworks', 'sequins'],
  /** They play themselves. */
  games: ['blocks', 'maze', 'invaders', 'snake', 'breaker'],
  /** Made of the object's own shape. The others can bend to it, but do not need it. */
  surface: ['contours', 'scan', 'liquid', 'chrome', 'light', 'rainbow']
} as const
/** No longer offered since 0.9. Projects that use them still show them. */
const RETIRED = ['fire', 'water', 'lightning', 'smoke', 'stars'] as const
export type Kind = keyof typeof KINDS
export type EffectId = (typeof KINDS)[Kind][number] | (typeof RETIRED)[number]
export const EFFECTS: readonly EffectId[] = Object.values(KINDS).flat()
export const isEffect = (e: string): boolean => [...EFFECTS, ...RETIRED].some((known) => known === e)

const SURFACE: readonly EffectId[] = KINDS.surface
export const isSurfaceEffect = (e: EffectId): boolean => SURFACE.includes(e)

/** What a mix deals. Effects made from a shape are for single objects, and a game needs a mask of some size. */
export const MIXED: readonly EffectId[] = [...KINDS.light, ...KINDS.nature, ...KINDS.patterns, ...KINDS.party]

/** The effects there were up to 0.9. Mixes from then have a number below `NEW_MIX` and go on dealing only these, in this order. */
const FIRST: readonly EffectId[] = [
  'waves', 'flow', 'smoke', 'fire', 'water', 'lightning', 'grid', 'stars', 'kaleidoscope', 'sweep', 'edge', 'pulse'
]
export const NEW_MIX = 1e6

/** Colors that are easy to tell apart, for masks and for mixed effects. */
export const COLORS = ['#35c8ff', '#ff5fa2', '#ffd23f', '#5cf08a', '#b18cff', '#ff8a3d', '#4a7dff', '#ff5a4d', '#2fe0c8', '#d6ff5c']

export type Fit = 'fill' | 'fit'
export type Scroll = 'off' | 'left' | 'right' | 'up' | 'down'
export type Side = 'left' | 'middle' | 'right'

/** Moves a picture away from the middle of its mask, in shares of the mask, and resizes it. */
export interface Place {
  x: number
  y: number
  zoom: number
  /** Width over height, both as shares of the mask. Unset is 1. Only games have this. */
  stretch?: number
  /** Degrees clockwise. Unset is straight. */
  turn?: number
}

/** How a picture sits on its mask, and on the object below. */
export interface Look {
  fit: Fit
  place?: Place
  /** How far it bends to the object's shape, and how strongly that shape is lit, 0 to 100. Unset is not at all. */
  relief?: number
  shade?: number
  /** How many times it repeats from one side of its box to the other. Unset is once. */
  tiles?: number
  /** How fast it runs to the right and up through its box, -100 to 100, coming back in on the other side. Unset stands still. */
  runX?: number
  runY?: number
  /** Shows it in shades of this color. Unset leaves it the colors it has. */
  color?: string
}

export const MAX_TILES = 20

/** Slider values run from 0 to 100, with 50 as the normal setting. */
export type Content =
  | { kind: 'color'; color: string }
  | {
      kind: 'effect'; effect: EffectId; color: string; speed: number; intensity: number; size: number
      /** How strongly the object's shape shows. Unset is the effect's own default. */
      relief?: number
      /** On a group: a different effect and color on every mask. The number picks which goes where. */
      mix?: number
      /** Degrees clockwise, here and below. Unset is straight. */
      turn?: number
      /** Where a game is played. Unset fills the mask, as all other effects do. */
      place?: Place
    }
  | {
      kind: 'shader'; shaderId: string; speed: number; intensity: number; size: number; relief: number
      /** Null leaves the shader the colors it has. */
      color: string | null
      /** Controls of its own that were moved. */
      values: Record<string, ParamValue>
      turn?: number
    }
  | ({ kind: 'image'; imageId: string; name: string } & Look)
  | ({ kind: 'video'; path: string; name: string } & Look)
  | {
      kind: 'text'; text: string; font: string; color: string; size: number; scroll: Scroll; speed: number
      /** Names one style of the font. Unset is its bold one. */
      face?: string
      /** Extra room between letters, in hundredths of the text's height. Unset is none. */
      spacing?: number
      /** Unset is the middle. Text that runs to the left or right has no side. */
      side?: Side
      /** How far it was moved, in shares of the mask. Unset is not at all. */
      x?: number
      y?: number
      turn?: number
    }

export type TextContent = Extract<Content, { kind: 'text' }>

/** Whether text runs along its lines, as one long line, or across them. Null when it stands still. */
export const runsOf = ({ scroll }: TextContent): 'along' | 'across' | null =>
  scroll === 'off' ? null : scroll === 'left' || scroll === 'right' ? 'along' : 'across'

export type Transition = 'cut' | 'fade' | 'wipe'

export interface Item {
  id: string
  content: Content
  /** Seconds on screen before the next item. */
  duration: number
  /** How this item takes over from the one before it. */
  transition: Transition
  /** Items sharing a layer play in turn. Higher layers show on top, at the same time. */
  layer: number
}

export type Picture = Extract<Content, { kind: 'image' | 'video' }>

type Effect = Extract<Content, { kind: 'effect' }>

type Game = Effect & { effect: (typeof KINDS)['games'][number] }

const GAMES: readonly EffectId[] = KINDS.games
/** A game has a place of its own in the mask, like a picture. */
export const isGame = (c: Content): c is Game => c.kind === 'effect' && c.mix === undefined && GAMES.includes(c.effect)

type OwnEffect = Extract<Content, { kind: 'shader' }>

/** A pasted shader with everything where it starts. */
export function ownContent(shader: Shader): OwnEffect {
  const source = sourceOf(shader)
  return {
    kind: 'shader', shaderId: shader.id, speed: 50, intensity: 50, size: 50, relief: source?.usesShape ? 50 : 0,
    color: source?.usesColor ? (source.color ?? COLORS[0]) : null, values: {}
  }
}

/** How strongly the object's shape shows, 0 to 100. */
export function reliefOf(c: Content): number {
  if (c.kind === 'color' || c.kind === 'text') return 0
  return c.relief ?? (c.kind === 'effect' && isSurfaceEffect(c.effect) ? 50 : 0)
}

/** Whether the object's shape has to be known to draw this. */
export const usesRelief = (c: Content): boolean =>
  reliefOf(c) > 0 || (c.kind === 'effect' && isSurfaceEffect(c.effect)) || (isPicture(c) && !!c.shade)

/** Always the same row of numbers from 0 to 1 for the same seed. */
export function chance(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

/** Goes through all of `list` in random order before starting again, never the same one twice in a row. */
function shuffled<T>(list: readonly T[], length: number, random: () => number): T[] {
  const out: T[] = []
  while (out.length < length) {
    const round = [...list]
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[round[i], round[j]] = [round[j], round[i]]
    }
    if (round[0] === out.at(-1)) round.push(round.shift()!)
    out.push(...round)
  }
  return out
}

/** The effect and color that a mix puts on the mask at `index` of its group. */
export function mixAt(seed: number, index: number): Pick<Effect, 'effect' | 'color'> {
  const at = <T>(list: readonly T[], seed: number): T => shuffled(list, index + 1, chance(seed))[index]
  return { effect: at(seed < NEW_MIX ? FIRST : MIXED, seed), color: at(COLORS, seed + 1e6) }
}

export const isPicture = (c: Content): c is Picture => c.kind === 'image' || c.kind === 'video'

/** Degrees clockwise. */
export const turnOf = (c: Content): number => (isPicture(c) ? c.place?.turn : c.kind === 'color' ? 0 : c.turn) ?? 0

/** Effects drawn along the mask's edge look the same at any angle. */
export const canTurn = (c: Content): boolean =>
  c.kind !== 'color' && !(c.kind === 'effect' && c.mix === undefined && ['edge', 'pulse'].includes(c.effect))

export const MIN_DURATION = 1
export const MAX_DURATION = 120
const TRANSITION_SECONDS = 1

/** The items of each layer in playing order, from the bottom layer up. */
export function rowsOf(items: Item[]): Item[][] {
  const layers = [...new Set(items.map((i) => i.layer))].sort((a, b) => a - b)
  return layers.map((layer) => items.filter((i) => i.layer === layer))
}

/** Puts an item at `index` among the items of `layer`. */
export function moveItemTo(items: Item[], id: string, layer: number, index: number): Item[] {
  const item = items.find((i) => i.id === id)
  if (!item) return items
  const row = items.filter((i) => i.layer === layer && i.id !== id)
  const at = Math.min(Math.max(index, 0), row.length)
  const same = item.layer === layer && items.filter((i) => i.layer === layer).indexOf(item) === at
  if (same) return items
  return [...items.filter((i) => i.layer !== layer && i.id !== id), ...row.toSpliced(at, 0, { ...item, layer })]
}

/** Swaps a layer with the one above it. */
export function raiseLayer(items: Item[], layer: number): Item[] {
  const above = Math.min(...items.map((i) => i.layer).filter((l) => l > layer))
  if (!Number.isFinite(above)) return items
  return items.map((i) => (i.layer === layer ? { ...i, layer: above } : i.layer === above ? { ...i, layer } : i))
}

export interface Showing {
  item: Item
  /** Seconds since this item came on. */
  local: number
  /** The item being replaced, while a transition runs. */
  from: { item: Item; local: number } | null
  /** 0..1: how far this item has taken over. */
  reveal: number
}

/**
 * What a mask shows `elapsed` seconds into the show. Items play in order and
 * start again after the last. `hold` keeps one item on, for editing it.
 */
export function showingAt(items: Item[], elapsed: number, hold: string | null): Showing | null {
  if (!items.length) return null
  const t = Math.max(elapsed, 0)
  const held = items.find((i) => i.id === hold) ?? (items.length === 1 ? items[0] : undefined)
  if (held) return { item: held, local: t, from: null, reveal: 1 }
  const total = items.reduce((sum, i) => sum + i.duration, 0)
  let local = t % total
  let index = 0
  while (index < items.length - 1 && local >= items[index].duration) local -= items[index++].duration
  const item = items[index]
  const before = items.at(index - 1)!
  const length = Math.min(TRANSITION_SECONDS, item.duration / 2)
  const isFirstEver = index === 0 && t < total
  if (item.transition === 'cut' || isFirstEver || local >= length) return { item, local, from: null, reveal: 1 }
  return { item, local, from: { item: before, local: before.duration + local }, reveal: local / length }
}

const isText = (v: unknown): v is string => typeof v === 'string'
const isPercent = (v: unknown): boolean => typeof v === 'number' && v >= 0 && v <= 100
const isColor = (v: unknown): boolean => isText(v) && /^#[0-9a-f]{6}$/i.test(v)

const isTurn = (v: number): boolean => Math.abs(v) <= 180
const isPlace = ({ x, y, zoom, stretch = 1 }: Place): boolean => [x, y, zoom, stretch].every(Number.isFinite) && zoom > 0 && stretch > 0

const isValue = (v: unknown): boolean => typeof v === 'boolean' || Number.isFinite(v) || isColor(v)

/** Checks an item read from a project file. */
export function isValidItem(i: Item, has: (kind: 'image' | 'shader', id: string) => boolean): boolean {
  const c = i.content
  if (!Number.isInteger(i.layer) || i.layer < 0 || !isTurn(turnOf(c))) return false
  const timed = isText(i.id) && i.duration >= MIN_DURATION && i.duration <= MAX_DURATION
  if (!timed || !['cut', 'fade', 'wipe'].includes(i.transition)) return false
  if (c.kind === 'color') return isColor(c.color)
  if (c.kind === 'effect')
    return (
      isEffect(c.effect) && isColor(c.color) && [c.speed, c.intensity, c.size, reliefOf(c)].every(isPercent) &&
      (c.mix === undefined || Number.isInteger(c.mix)) && (!c.place || isPlace(c.place))
    )
  if (c.kind === 'shader')
    return (
      has('shader', c.shaderId) && [c.speed, c.intensity, c.size, c.relief].every(isPercent) && (c.color === null || isColor(c.color)) &&
      !!c.values && Object.values(c.values).every(isValue)
    )
  if (isPicture(c)) {
    if (!['fill', 'fit'].includes(c.fit) || !isText(c.name) || (c.place && !isPlace(c.place))) return false
    if (![reliefOf(c), c.shade ?? 0].every(isPercent)) return false
    const { tiles = 1, runX = 0, runY = 0 } = c
    if (!Number.isInteger(tiles) || tiles < 1 || tiles > MAX_TILES || ![runX, runY].every((v) => Math.abs(v) <= 100)) return false
    if (c.color !== undefined && !isColor(c.color)) return false
    return c.kind === 'image' ? has('image', c.imageId) : isText(c.path)
  }
  if (c.kind === 'text')
    return (
      isText(c.text) && isText(c.font) && isColor(c.color) && [c.size, c.speed].every(isPercent) &&
      ['off', 'left', 'right', 'up', 'down'].includes(c.scroll) && (c.face === undefined || isText(c.face)) &&
      Math.abs(c.spacing ?? 0) <= 100 && ['left', 'middle', 'right'].includes(c.side ?? 'middle') &&
      [c.x ?? 0, c.y ?? 0].every(Number.isFinite)
    )
  return false
}
