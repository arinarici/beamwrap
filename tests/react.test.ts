import { describe, expect, it } from 'vitest'
import { BANDS } from '../src/shared/bands'
import {
  STILL, STILL_SOUND, autoDirection, brightness, gridOf, lampsOf, levelIn, reactionAlone, reacts, readException, readReaction, readSound, sharpened
} from '../src/shared/react'
import type { Direction, Lamp, Reaction, Reacting, Spot } from '../src/shared/react'

const spot = (x: number, y: number, width = 90, height = 40): Spot => ({ x, y, width, height })
/** Always the same "random" numbers, -1 to 1. */
const jitter = (i: number): number => ((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1 * 2 - 1

/** A wall of bricks, every other row half a brick to the right. The first row is on top. */
const wall = (columns: number, rows: number, noise = 0): Spot[] =>
  Array.from({ length: columns * rows }, (_, i) => {
    const row = Math.floor(i / columns)
    return spot(100 * (i % columns) + (row % 2) * 50 + noise * 100 * jitter(i), 50 * row + noise * 50 * jitter(i + 999))
  })
const books = (n: number): Spot[] => Array.from({ length: n }, (_, i) => spot(40 * i + 5 * jitter(i), 300 + 8 * jitter(i + 50), 30 + 8 * jitter(i + 9), 200 + 30 * jitter(i + 77)))

const reaction = (more: Partial<Reaction> = {}): Reaction => ({ ...STILL, mode: 'equalizer', rest: 0, ...more })
const member = (id: string, more: Partial<Reacting> = {}): Reacting => ({ id, group: 'g', reaction: STILL, exception: null, ...more })

/** The lamps of a group with masks at these spots. */
function lamps(spots: Spot[], more: Partial<Reaction> = {}): Lamp[] {
  const masks = spots.map((_, i) => member(String(i)))
  const found = lampsOf(masks, [{ id: 'g', reaction: reaction(more) }], (m) => spots[Number(m.id)])
  return spots.map((_, i) => found.get(String(i))!)
}

const all = (level: number): number[] => Array<number>(BANDS).fill(level)
/** Only these shares of the bands sound, 0..1. */
const between = (low: number, high: number, level = 1): number[] => all(0).map((_, i) => ((i + 0.5) / BANDS >= low && (i + 0.5) / BANDS < high ? level : 0))
const lit = (list: Lamp[], levels: number[]): number[] => list.map((l) => Math.round(brightness(l, levels) * 100) / 100)
const middle = (l: Lamp): number => (l.low + l.high) / 2

describe('rows and columns', () => {
  it('are found in a wall of bricks, though every other row is shifted', () => {
    for (const noise of [0, 0.05, 0.1]) {
      const grid = gridOf(wall(8, 5, noise))
      expect(grid.rows).toBe(5)
      expect([8, 9]).toContain(grid.columns)
      expect(grid.row).toEqual(Array.from({ length: 40 }, (_, i) => Math.floor(i / 8)))
    }
  })
  it('are found when bricks are missing, as around a window', () => {
    const holey = wall(10, 6).filter((_, i) => ![22, 23, 24, 32, 33, 34, 3, 47].includes(i))
    const grid = gridOf(holey)
    expect(grid.rows).toBe(6)
    expect([10, 11]).toContain(grid.columns)
  })
  it('are found on a shelf, where every book has its own size', () => {
    const grid = gridOf(books(12))
    expect(grid.rows).toBe(1)
    expect(Math.abs(grid.columns - 12)).toBeLessThanOrEqual(1)
  })
  it('do not need more than one mask, or masks in different places', () => {
    expect(gridOf([spot(5, 5)])).toMatchObject({ rows: 1, columns: 1, across: [0.5] })
    expect(gridOf([spot(5, 5), spot(5, 5)])).toMatchObject({ rows: 1, columns: 1 })
    expect(gridOf([])).toMatchObject({ rows: 0 })
  })
  it('are found in stairs, where no two masks share a row', () => {
    expect(gridOf([0, 1, 2, 3].map((i) => spot(100 * i, 50 * i)))).toMatchObject({ rows: 4, columns: 4 })
  })
})

describe('the direction it starts with', () => {
  it('is up where there are rows and columns, and one by one otherwise', () => {
    expect(autoDirection(gridOf(wall(8, 5)))).toBe('up')
    expect(autoDirection(gridOf(books(12)))).toBe('each')
    expect(autoDirection(gridOf([0, 1, 2].map((i) => spot(0, 60 * i))))).toBe('each')
    expect(autoDirection(gridOf([spot(0, 0)]))).toBe('each')
  })
  it('stays what someone picked', () => {
    expect(lamps(wall(4, 3), { direction: 'down' })).toEqual(lamps(wall(4, 3), { direction: 'down' }))
    expect(lamps(wall(4, 3))).toEqual(lamps(wall(4, 3), { direction: 'up' }))
    expect(lamps(books(5))).toEqual(lamps(books(5), { direction: 'each' }))
  })
})

describe('an equalizer on a wall of bricks', () => {
  const spots = wall(8, 4)
  const rowsLit = (direction: Direction, level: number): number[] => {
    const now = lit(lamps(spots, { direction }), all(level))
    return [0, 1, 2, 3].map((r) => now[r * 8 + 3])
  }
  it('fills from the bottom up, and the brick at the edge is partly lit', () => {
    expect(rowsLit('up', 0)).toEqual([0, 0, 0, 0])
    expect(rowsLit('up', 0.5)).toEqual([0, 0, 1, 1])
    expect(rowsLit('up', 0.625)).toEqual([0, 0.5, 1, 1])
    expect(rowsLit('up', 1)).toEqual([1, 1, 1, 1])
  })
  it('hangs from the top when it goes down', () => {
    expect(rowsLit('down', 0.625)).toEqual([1, 1, 0.5, 0])
  })
  it('has the bass on the left and the treble on the right, or the other way round', () => {
    const bass = lit(lamps(spots, { direction: 'up' }), between(0, 0.25))
    expect(bass[24]).toBe(1)
    expect(bass.slice(28, 32)).toEqual([0, 0, 0, 0])
    const flipped = lit(lamps(spots, { direction: 'up', flipped: true }), between(0, 0.25))
    expect(flipped[24]).toBe(0)
    expect(flipped[31]).toBe(1)
  })
  it('keeps the bars whole when the bricks were drawn by hand', () => {
    // Every brick below a lit one is lit too, whichever way the hand shook.
    const rough = wall(8, 4, 0.08)
    const now = lit(lamps(rough, { direction: 'up' }), all(0).map((_, i) => 0.5 + 0.5 * Math.sin(i / 4)))
    for (let i = 0; i < 16; i++) expect(now[i + 16] + 0.35).toBeGreaterThan(now[i])
  })
  it('grows sideways, with a tone for every row', () => {
    const right = lamps(spots, { direction: 'right' })
    const half = lit(right, all(0.5))
    expect(half.slice(0, 3)).toEqual([1, 1, 1])
    expect(half.slice(5, 8)).toEqual([0, 0, 0])
    expect(lit(lamps(spots, { direction: 'left' }), all(0.5)).slice(0, 3)).toEqual([0, 0, 0])
    // The bottom row is the bass.
    const bass = lit(right, between(0, 0.25))
    expect([bass[0], bass[24]]).toEqual([0, 1])
    // Half a brick to the right needs half a step more.
    expect(right[8].from).toBeGreaterThan(right[0].from)
    expect(right[8].from).toBeLessThan(right[1].from)
  })
  it('opens from the middle with how loud everything is', () => {
    const row = [0, 1, 2, 3, 4].map((i) => spot(100 * i, 0))
    const center = lamps(row, { direction: 'center' })
    expect(lit(center, all(1 / 3))).toEqual([0, 0, 1, 0, 0])
    expect(lit(center, all(2 / 3))).toEqual([0, 1, 1, 1, 0])
    expect(lit(center, all(1))).toEqual([1, 1, 1, 1, 1])
    expect(center.every((l) => l.low === 0 && l.high === 1)).toBe(true)
  })
  it('gives every mask a tone of its own, one by one', () => {
    const each = lamps(books(8), { direction: 'each' })
    const tones = each.map(middle)
    expect(tones).toEqual(tones.toSorted((a, b) => a - b))
    expect(each.every((l) => l.from === 0 && l.to === 1)).toBe(true)
    expect(lit(each, between(0, 1 / 8, 0.4))).toEqual([0.4, 0, 0, 0, 0, 0, 0, 0])
    expect(lamps(books(8), { direction: 'each', flipped: true }).map(middle)).toEqual(tones.toReversed())
  })
  it('has as many bands as columns, until someone changes that', () => {
    const width = (l: Lamp): number => l.high - l.low
    expect(width(lamps(books(8), { direction: 'each' })[3])).toBeCloseTo(1 / 8)
    expect(width(lamps(books(8), { direction: 'each', bands: 4 })[3])).toBeCloseTo(1 / 4)
    expect(width(lamps(spots, { direction: 'right' })[3])).toBeCloseTo(1 / 4)
  })
  it('takes one mask, many masks, and masks in the same place', () => {
    for (const spots of [[spot(3, 3)], [spot(3, 3), spot(3, 3)], wall(20, 10)])
      for (const direction of ['up', 'down', 'right', 'left', 'center', 'each'] as const)
        for (const l of lamps(spots, { direction })) {
          expect([l.low, l.high, l.from, l.to].every((v) => v >= 0 && v <= 1)).toBe(true)
          expect(l.high).toBeGreaterThan(l.low)
          expect(l.to).toBeGreaterThan(l.from)
          expect(brightness(l, all(1))).toBeCloseTo(1, 6)
          expect(brightness(l, all(0))).toBe(0)
        }
  })
})

describe('what a mask follows', () => {
  const at = (m: Reacting): Spot => spot(100 * Number(m.id), 0)
  const from = (masks: Reacting[], more: Partial<Reaction>): Map<string, Lamp> => lampsOf(masks, [{ id: 'g', reaction: { ...STILL, rest: 0, ...more } }], at)
  it('is nothing at first', () => {
    expect(from([member('0'), member('1'), member('2', { group: null })], {}).size).toBe(0)
  })
  it('is its group: all at once, by the chosen part of the music', () => {
    const bass = from([member('0'), member('1')], { mode: 'together', part: 'bass' })
    expect(bass.get('0')).toEqual(bass.get('1'))
    expect(brightness(bass.get('0')!, between(0, 0.2))).toBeGreaterThan(0.8)
    expect(brightness(bass.get('0')!, between(0.5, 1))).toBe(0)
    const treble = from([member('0')], { mode: 'together', part: 'treble' })
    expect(brightness(treble.get('0')!, between(0, 0.5))).toBe(0)
    expect(brightness(from([member('0')], { mode: 'together' }).get('0')!, all(0.6))).toBeCloseTo(0.6)
  })
  it('can be nothing, or a band of its own, for some in the group', () => {
    for (const mode of ['together', 'equalizer'] as const) {
      const found = from([member('0'), member('1', { exception: 'off' }), member('2', { exception: 0.95 }), member('3')], { mode })
      expect(found.has('1')).toBe(false)
      expect(brightness(found.get('2')!, between(0.9, 1))).toBeGreaterThan(0.9)
      expect(brightness(found.get('2')!, between(0, 0.8))).toBe(0)
      // The others keep their places.
      expect(found.get('3')).toEqual(from(['0', '1', '2', '3'].map((id) => member(id)), { mode }).get('3'))
    }
  })
  it('keeps its step in the bar when it has a band of its own', () => {
    const spots = wall(4, 4)
    const masks = spots.map((_, i) => member(String(i), { exception: i === 0 ? 0.9 : null }))
    const [top] = lampsOf(masks, [{ id: 'g', reaction: reaction({ direction: 'up' }) }], (m) => spots[Number(m.id)]).values()
    expect([top.from, top.to]).toEqual([0.75, 1])
    expect(middle(top)).toBeCloseTo(0.875, 1)
  })
  it('is its own setting when its group has none, but an equalizer takes a group', () => {
    const own = { ...STILL, mode: 'together', part: 'mid' } as const
    const found = from([member('0', { reaction: own }), member('1', { group: null, reaction: own }), member('2', { group: null, reaction: { ...own, mode: 'equalizer' } })], {})
    expect(found.size).toBe(3)
    expect(found.get('0')).toEqual(found.get('1'))
    expect(found.get('2')).toEqual(found.get('1'))
    expect(from([member('0', { reaction: own })], { mode: 'together', part: 'bass' }).get('0')!.low).toBe(0)
  })
  it('leaves some light when it is quiet', () => {
    const lamp = from([member('0')], { mode: 'together', rest: 20 }).get('0')!
    expect(brightness(lamp, all(0))).toBeCloseTo(0.2)
    expect(brightness(lamp, all(1))).toBe(1)
  })
  it('is known without looking at where the masks are', () => {
    const groups = [{ id: 'g', reaction: reaction() }]
    expect(reacts(member('0'), groups)).toBe(true)
    expect(reacts(member('0', { exception: 'off' }), groups)).toBe(false)
    expect(reacts(member('0', { group: null }), groups)).toBe(false)
    expect(reacts(member('0', { group: null, reaction: reaction({ mode: 'together' }) }), [])).toBe(true)
  })
})

describe('leaving a group', () => {
  it('turns the equalizer into together, and keeps the rest', () => {
    expect(reactionAlone(member('0'), reaction({ part: 'mid', rest: 30, direction: 'left' }))).toEqual({ ...STILL, mode: 'together', part: 'mid', rest: 30 })
    expect(reactionAlone(member('0'), reaction({ mode: 'together', part: 'bass' }))).toMatchObject({ mode: 'together', part: 'bass' })
  })
  it('remembers the exceptions', () => {
    expect(reactionAlone(member('0', { exception: 'off' }), reaction()).mode).toBe('off')
    expect(reactionAlone(member('0', { exception: 0.05 }), reaction())).toMatchObject({ mode: 'together', part: 'bass' })
    expect(reactionAlone(member('0', { exception: 0.95 }), reaction())).toMatchObject({ mode: 'together', part: 'treble' })
  })
  it('leaves its own setting alone when the group had none', () => {
    const own = reaction({ mode: 'together', part: 'treble' })
    expect(reactionAlone(member('0', { reaction: own }), STILL)).toEqual(own)
    expect(reactionAlone(member('0'), STILL)).toEqual(STILL)
  })
})

describe('levels', () => {
  it('are read between bands without a jump', () => {
    const levels = all(0).with(8, 1).with(9, 1)
    expect(levelIn(levels, 8 / 32, 10 / 32)).toBeCloseTo(1)
    let last = levelIn(levels, 8 / 32, 10 / 32)
    for (let shift = 0; shift < 3; shift += 0.05) {
      const now = levelIn(levels, (8 + shift) / 32, (10 + shift) / 32)
      expect(now).toBeLessThanOrEqual(last + 1e-9)
      last = now
    }
    expect(last).toBe(0)
  })
  it('light up more easily, or only at the loudest, without going out of range', () => {
    expect(sharpened([0, 0.5, 1], 50)).toEqual([0, 0.5, 1])
    const [low, high] = [sharpened([0, 0.5, 1], 0), sharpened([0, 0.5, 1], 100)]
    expect([low[0], low[2], high[0], high[2]]).toEqual([0, 1, 0, 1])
    expect(low[1]).toBeLessThan(0.1)
    expect(high[1]).toBeGreaterThan(0.8)
  })
})

describe('project files', () => {
  it('from before are off', () => {
    expect(readReaction(undefined)).toEqual(STILL)
    expect(STILL.mode).toBe('off')
    expect(readException(undefined)).toBe(null)
    expect(readSound(undefined)).toEqual(STILL_SOUND)
  })
  it('keep every setting', () => {
    const full: Reaction = { mode: 'equalizer', part: 'mid', direction: 'left', bands: 12, rest: 40, flipped: true }
    expect(readReaction(JSON.parse(JSON.stringify(full)))).toEqual(full)
    expect([readException('off'), readException(0.4), readException(null)]).toEqual(['off', 0.4, null])
    expect(readSound({ sensitivity: 20, fade: 80, delay: 250 })).toEqual({ sensitivity: 20, fade: 80, delay: 250 })
  })
  it('are turned away when they are damaged', () => {
    for (const bad of [null, 5, {}, { ...STILL, mode: 'loud' }, { ...STILL, direction: 'x' }, { ...STILL, bands: 0 }, { ...STILL, bands: 2.5 }, { ...STILL, rest: 200 }, { ...STILL, flipped: 1 }])
      expect(() => readReaction(bad)).toThrow()
    for (const bad of ['on', -1, 2, NaN]) expect(() => readException(bad)).toThrow()
    for (const bad of [null, { sensitivity: 50 }, { ...STILL_SOUND, delay: 9999 }]) expect(() => readSound(bad)).toThrow()
  })
})
