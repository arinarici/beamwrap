/** What a mask shows, and when. No DOM, no state. */

export const EFFECTS = [
  'waves', 'flow', 'smoke', 'fire', 'water', 'lightning',
  'grid', 'stars', 'kaleidoscope', 'sweep', 'edge', 'pulse'
] as const
export type EffectId = (typeof EFFECTS)[number]

export const FONTS = [
  'Helvetica Neue', 'Avenir Next', 'Futura', 'Impact', 'Georgia', 'Didot',
  'American Typewriter', 'Marker Felt', 'Menlo'
] as const

export type Fit = 'fill' | 'fit'
export type Scroll = 'off' | 'left' | 'right'

/** Slider values run from 0 to 100, with 50 as the normal setting. */
export type Content =
  | { kind: 'color'; color: string }
  | { kind: 'effect'; effect: EffectId; color: string; speed: number; intensity: number; size: number }
  | { kind: 'image'; imageId: string; name: string; fit: Fit }
  | { kind: 'video'; path: string; name: string; fit: Fit }
  | { kind: 'text'; text: string; font: string; color: string; size: number; scroll: Scroll; speed: number }

export type Transition = 'cut' | 'fade' | 'wipe'

export interface Item {
  id: string
  content: Content
  /** Seconds on screen before the next item. */
  duration: number
  /** How this item takes over from the one before it. */
  transition: Transition
}

export const MIN_DURATION = 1
export const MAX_DURATION = 120
const TRANSITION_SECONDS = 1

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

/** 0..1 across the whole sequence, for the playhead. */
export function progressAt(items: Item[], elapsed: number): number {
  const total = items.reduce((sum, i) => sum + i.duration, 0)
  return total ? (Math.max(elapsed, 0) % total) / total : 0
}

const isText = (v: unknown): v is string => typeof v === 'string'
const isPercent = (v: unknown): boolean => typeof v === 'number' && v >= 0 && v <= 100
const isColor = (v: unknown): boolean => isText(v) && /^#[0-9a-f]{6}$/i.test(v)

/** Checks an item read from a project file. */
export function isValidItem(i: Item, hasImage: (id: string) => boolean): boolean {
  const c = i.content
  const timed = isText(i.id) && i.duration >= MIN_DURATION && i.duration <= MAX_DURATION
  if (!timed || !['cut', 'fade', 'wipe'].includes(i.transition)) return false
  if (c.kind === 'color') return isColor(c.color)
  if (c.kind === 'effect')
    return EFFECTS.includes(c.effect) && isColor(c.color) && [c.speed, c.intensity, c.size].every(isPercent)
  if (c.kind === 'image') return hasImage(c.imageId) && ['fill', 'fit'].includes(c.fit)
  if (c.kind === 'video') return isText(c.path) && isText(c.name) && ['fill', 'fit'].includes(c.fit)
  if (c.kind === 'text')
    return (
      isText(c.text) && isText(c.font) && isColor(c.color) && [c.size, c.speed].every(isPercent) &&
      ['off', 'left', 'right'].includes(c.scroll)
    )
  return false
}
