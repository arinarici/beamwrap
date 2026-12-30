import { BANDS, rangeOf } from './bands'
import type { Range } from './bands'

export type Part = 'all' | Range

/**
 * How an equalizer grows. Up and down have a tone for every column, right and left one for every row. From the
 * center everything opens with how loud the music is. With each, every mask is a tone and changes its brightness.
 */
export type Direction = 'up' | 'down' | 'right' | 'left' | 'center' | 'each'
export const DIRECTIONS: Direction[] = ['up', 'down', 'right', 'left', 'center', 'each']

/** How a mask or a group follows the music. */
export interface Reaction {
  /** Together lights up everything at once. An equalizer takes a group. */
  mode: 'off' | 'together' | 'equalizer'
  /** What together listens to. */
  part: Part
  /** Null until someone picks one: it then depends on where the masks are. */
  direction: Direction | null
  /** Null for as many as there are columns, rows or masks. */
  bands: number | null
  /** Light that is left when it is quiet, in percent. */
  rest: number
  /** Has the bass on the other side. */
  flipped: boolean
}

export const STILL: Reaction = { mode: 'off', part: 'all', direction: null, bands: null, rest: 10, flipped: false }

/** Sets a mask apart from its group: it does not react, or has a band of its own, 0 for the lowest to 1 for the highest. */
export type Exception = 'off' | number | null

/** The part of a mask that says how it follows the music. */
export interface Reacting {
  id: string
  group: string | null
  /** Its own. It counts while its group has none. */
  reaction: Reaction
  exception: Exception
}

interface ReactingGroup {
  id: string
  reaction: Reaction
}

/** How the whole project hears the music. */
export interface SoundSettings {
  /** 0..100. More lights up at quieter moments. */
  sensitivity: number
  /** 0..100, how fast the light goes out. */
  fade: number
  /** Milliseconds the light waits, for loudspeakers that are late. */
  delay: number
}

export const STILL_SOUND: SoundSettings = { sensitivity: 50, fade: 50, delay: 0 }
export const MAX_DELAY = 500

/** Where a mask is on the projector, in pixels, with y down: its middle and its size. */
export interface Spot {
  x: number
  y: number
  width: number
  height: number
}

/** All there is to know to light one mask. Everything goes from 0 to 1. */
export interface Lamp {
  /** The part of the bands it listens to. */
  low: number
  high: number
  /** It begins to light up at this level, and is fully lit at that one. */
  from: number
  to: number
  /** Light that is left when it is quiet. */
  rest: number
}

const clamp = (v: number): number => Math.min(Math.max(v, 0), 1)

// ---- Levels ----

/** How loud a part of the bands is. The louder ones count for more. A small shift of the part is a small change. */
export function levelIn(levels: number[], low: number, high: number): number {
  const [from, to] = [low * levels.length, high * levels.length]
  let sum = 0
  let weight = 0
  for (let i = Math.max(Math.floor(from), 0); i < Math.min(to, levels.length); i++) {
    const share = Math.min(to, i + 1) - Math.max(from, i)
    // Rounding can leave a sliver of a neighbour.
    if (share < 1e-6) continue
    sum += share * levels[i] ** 4
    weight += share
  }
  return weight ? (sum / weight) ** 0.25 : 0
}

/** 0..1 */
export function brightness(lamp: Lamp, levels: number[]): number {
  const lit = clamp((levelIn(levels, lamp.low, lamp.high) - lamp.from) / (lamp.to - lamp.from))
  return lamp.rest + (1 - lamp.rest) * lit
}

/** Bends the levels, so that quieter moments light up more or less. Dark and fully lit stay what they are. */
export const sharpened = (levels: number[], sensitivity: number): number[] =>
  sensitivity === 50 ? levels : levels.map((l) => l ** (4 ** ((50 - sensitivity) / 50)))

// ---- Where the masks are ----

const median = (list: number[]): number => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)]

/** Sorts values into heaps that are at least half a mask apart. Gives the heap of each, counted from the lowest. */
function heaps(values: number[], size: number): number[] {
  const heap = Array<number>(values.length).fill(0)
  let [current, sum, count] = [0, 0, 0]
  for (const i of values.map((_, i) => i).sort((a, b) => values[a] - values[b])) {
    if (count && values[i] - sum / count > size / 2) [current, sum, count] = [current + 1, 0, 0]
    heap[i] = current
    sum += values[i]
    count++
  }
  return heap
}

export interface Grid {
  rows: number
  columns: number
  /** The row of each mask, from the top. */
  row: number[]
  /** How far to the right each mask is. In a plain grid that is the middle of its column, 0..1. */
  across: number[]
}

/**
 * Finds rows and columns. Masks in a row are about as high up. Columns are counted by how far neighbours in a row
 * are apart, because in a brick wall every other row is shifted by half a brick.
 */
export function gridOf(spots: Spot[]): Grid {
  if (!spots.length) return { rows: 0, columns: 0, row: [], across: [] }
  const width = median(spots.map((s) => s.width))
  const row = heaps(spots.map((s) => s.y), median(spots.map((s) => s.height)))
  const rows = Math.max(...row) + 1
  const xs = spots.map((s) => s.x)
  const left = Math.min(...xs)
  const span = Math.max(...xs) - left
  const steps = Array.from({ length: rows }, (_, r) => xs.filter((_, i) => row[i] === r).sort((a, b) => a - b))
    .flatMap((line) => line.slice(1).map((x, i) => x - line[i]))
    .filter((step) => step > width / 4)
  const counted = steps.length ? Math.round(span / median(steps)) + 1 : Math.max(...heaps(xs, width)) + 1
  const columns = span > 0 ? Math.min(counted, spots.length) : 1
  return { rows, columns, row, across: xs.map((x) => (columns > 1 ? (((x - left) / span) * (columns - 1) + 0.5) / columns : 0.5)) }
}

export const autoDirection = ({ rows, columns }: Grid): Direction => (rows > 1 && columns > 1 ? 'up' : 'each')

/** How many bands a direction has when nobody chose. */
export function autoBands(direction: Direction, { rows, columns, row }: Grid): number {
  return Math.min(direction === 'each' ? row.length : direction === 'center' ? 1 : direction === 'up' || direction === 'down' ? columns : rows, BANDS)
}

/** What an equalizer does: as someone chose, or else by where its masks are. */
export function directionOf(reaction: Reaction, spots: Spot[]): { direction: Direction; bands: number; grid: Grid } {
  const grid = gridOf(spots)
  const direction = reaction.direction ?? autoDirection(grid)
  return { direction, bands: reaction.bands ?? autoBands(direction, grid), grid }
}

// ---- Lamps ----

/** A part of the bands around a spot, as wide as one of `bands`. */
function around(at: number, bands: number): Pick<Lamp, 'low' | 'high'> {
  const half = 0.5 / bands
  const middle = Math.min(Math.max(at, half), 1 - half)
  return { low: clamp(middle - half), high: clamp(middle + half) }
}

/** Bands of a mask that picked its own, when its group does not say. */
export const OWN_BANDS = 8

const inPart = (part: Part): Pick<Lamp, 'low' | 'high'> => {
  if (part === 'all') return { low: 0, high: 1 }
  const bands = Array.from({ length: BANDS }, (_, i) => i).filter((i) => rangeOf(i) === part)
  return { low: bands[0] / BANDS, high: (bands.at(-1)! + 1) / BANDS }
}

function equalizer(reaction: Reaction, spots: Spot[]): Lamp[] {
  const { direction, bands, grid } = directionOf(reaction, spots)
  const { rows, columns, row, across } = grid
  const rest = reaction.rest / 100
  const tone = (at: number): Pick<Lamp, 'low' | 'high'> => around(reaction.flipped ? 1 - at : at, bands)
  const step = (at: number, count: number): Pick<Lamp, 'from' | 'to'> => ({ from: clamp(at / count), to: clamp((at + 1) / count) })
  if (direction === 'center') {
    const middle = (list: number[]): number => (Math.min(...list) + Math.max(...list)) / 2
    const [x, y] = [middle(spots.map((s) => s.x)), middle(spots.map((s) => s.y))]
    const away = spots.map((s) => Math.hypot(s.x - x, s.y - y))
    const nearest = Math.min(...away)
    const reach = Math.max(...away) - nearest
    const rings = Math.ceil(Math.max(rows, columns) / 2)
    return away.map((d) => ({ low: 0, high: 1, ...step(reach > 0 ? ((d - nearest) / reach) * (rings - 1) : 0, rings), rest }))
  }
  if (direction === 'each') {
    // From the bottom left, row by row.
    const order = spots.map((_, i) => i).sort((a, b) => row[b] - row[a] || spots[a].x - spots[b].x)
    return spots.map((_, i) => ({ ...tone((order.indexOf(i) + 0.5) / spots.length), from: 0, to: 1, rest }))
  }
  return spots.map((_, i) => {
    const up = rows - 1 - row[i]
    const right = across[i] * columns - 0.5
    if (direction === 'up' || direction === 'down') return { ...tone(across[i]), ...step(direction === 'up' ? up : row[i], rows), rest }
    return { ...tone((up + 0.5) / rows), ...step(direction === 'right' ? right : columns - 1 - right, columns), rest }
  })
}

const together = ({ part, rest }: Reaction): Lamp => ({ ...inPart(part), from: 0, to: 1, rest: rest / 100 })

const groupOf = <G extends ReactingGroup>(mask: Reacting, groups: G[]): G | undefined => groups.find((g) => g.id === mask.group && g.reaction.mode !== 'off')

/** Whether the music changes this mask. */
export const reacts = (mask: Reacting, groups: ReactingGroup[]): boolean =>
  groupOf(mask, groups) ? mask.exception !== 'off' : mask.reaction.mode !== 'off'

/** The lamps of all masks that follow the music, by id. `spotOf` says where a mask is, or null when it is empty. */
export function lampsOf<M extends Reacting>(masks: M[], groups: ReactingGroup[], spotOf: (mask: M) => Spot | null): Map<string, Lamp> {
  const lamps = new Map<string, Lamp>()
  for (const m of masks) if (!groupOf(m, groups) && m.reaction.mode !== 'off') lamps.set(m.id, together(m.reaction))
  for (const { id, reaction } of groups) {
    if (reaction.mode === 'off') continue
    const members = masks.flatMap((m) => {
      const spot = m.group === id ? spotOf(m) : null
      return spot ? [{ m, spot }] : []
    })
    const spots = members.map(({ spot }) => spot)
    const found = reaction.mode === 'equalizer' ? equalizer(reaction, spots) : spots.map(() => together(reaction))
    for (const [i, { m }] of members.entries()) {
      if (m.exception === 'off') continue
      lamps.set(m.id, m.exception === null ? found[i] : { ...found[i], ...around(m.exception, OWN_BANDS) })
    }
  }
  return lamps
}

/** What a mask goes on doing when it leaves a group, or its group ends. */
export function reactionAlone(mask: Reacting, group: Reaction): Reaction {
  if (group.mode === 'off') return mask.reaction
  if (mask.exception === 'off') return STILL
  const part = typeof mask.exception === 'number' ? rangeOf(Math.min(Math.floor(mask.exception * BANDS), BANDS - 1)) : group.part
  return { ...STILL, mode: 'together', part, rest: group.rest }
}

// ---- Project files. Those from before the app could listen have none of this. ----

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max

export function readReaction(value: unknown): Reaction {
  if (value === undefined) return STILL
  const ok =
    isObject(value) &&
    ['off', 'together', 'equalizer'].includes(value.mode as string) &&
    ['all', 'bass', 'mid', 'treble'].includes(value.part as string) &&
    (value.direction === null || DIRECTIONS.includes(value.direction as Direction)) &&
    (value.bands === null || (within(value.bands, 1, BANDS) && Number.isInteger(value.bands))) &&
    within(value.rest, 0, 100) &&
    typeof value.flipped === 'boolean'
  if (!ok) throw new Error('Bad reaction')
  const { mode, part, direction, bands, rest, flipped } = value as unknown as Reaction
  return { mode, part, direction, bands, rest, flipped }
}

export function readException(value: unknown): Exception {
  if (value === undefined || value === null) return null
  if (value === 'off' || within(value, 0, 1)) return value
  throw new Error('Bad reaction')
}

export function readSound(value: unknown): SoundSettings {
  if (value === undefined) return STILL_SOUND
  if (!isObject(value) || !within(value.sensitivity, 0, 100) || !within(value.fade, 0, 100) || !within(value.delay, 0, MAX_DELAY)) throw new Error('Bad sound')
  return { sensitivity: value.sensitivity, fade: value.fade, delay: value.delay }
}
