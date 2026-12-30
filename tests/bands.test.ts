import { describe, expect, it } from 'vitest'
import { BANDS, BAND_EDGES, hear, loudness, merged, newEar, rangeOf } from '../src/shared/bands'
import type { Ear } from '../src/shared/bands'

const RATE = 48000
const STEPS = 2048
const FLOOR = -100
const FRAME = 1 / 60

/** A spectrum that is silent except for these tones, in hertz and decibels. */
function tones(list: [number, number][]): Float32Array {
  const spectrum = new Float32Array(STEPS).fill(-Infinity)
  for (const [hertz, decibels] of list) spectrum[Math.round(hertz / (RATE / 2 / STEPS))] = decibels
  return spectrum
}

const bandAt = (hertz: number): number => BAND_EDGES.findIndex((e) => e > hertz) - 1

/** Every band this loud. */
const all = (decibels: number): number[] => Array<number>(BANDS).fill(decibels)

function listen(ear: Ear, loud: number[], seconds: number, floor = FLOOR): Ear {
  for (let t = 0; t < seconds; t += FRAME) ear = hear(ear, loud, FRAME, floor)
  return ear
}

describe('splitting the sound', () => {
  it('spans the same interval with every band', () => {
    const steps = BAND_EDGES.slice(1).map((e, i) => e / BAND_EDGES[i])
    expect(BAND_EDGES).toHaveLength(BANDS + 1)
    for (const s of steps) expect(s).toBeCloseTo(steps[0], 6)
  })
  it('finds a tone in the band it belongs to', () => {
    for (const hertz of [100, 440, 1000, 5000, 12000]) {
      const loud = loudness(tones([[hertz, -20]]), RATE)
      expect(Math.abs(loud.indexOf(Math.max(...loud)) - bandAt(hertz))).toBeLessThanOrEqual(hertz < 200 ? 1 : 0)
    }
  })
  it('keeps the power of a tone, however narrow its bands are', () => {
    for (const hertz of [82, 5000]) {
      const power = loudness(tones([[hertz, -20]]), RATE).reduce((sum, d) => sum + 10 ** (d / 10), 0)
      expect(10 * Math.log10(power)).toBeCloseTo(-20, 1)
    }
  })
  it('takes silence', () => {
    const loud = loudness(tones([]), RATE)
    expect(loud.every(Number.isFinite)).toBe(true)
    expect(listen(newEar(), loud, 1).levels.every((l) => l === 0)).toBe(true)
  })
  it('works at other sample rates', () => {
    const loud = loudness(new Float32Array(1024).fill(-60), 16000)
    expect(loud.every(Number.isFinite)).toBe(true)
    // Above half the sample rate there is nothing to hear.
    expect(loud[BANDS - 1]).toBe(-120)
  })
  it('calls bands bass, mid or treble', () => {
    expect([60, 1000, 8000].map((h) => rangeOf(bandAt(h)))).toEqual(['bass', 'mid', 'treble'])
  })
})

describe('hearing', () => {
  it('lights up at once and goes out slowly', () => {
    let ear = listen(newEar(), all(-30), 0.5)
    expect(Math.min(...ear.levels)).toBeGreaterThan(0.95)
    ear = listen(ear, all(-120), 0.1)
    expect(Math.min(...ear.levels)).toBeGreaterThan(0.5)
    ear = listen(ear, all(-120), 1.4)
    expect(Math.max(...ear.levels)).toBeLessThan(0.02)
    expect(Math.min(...listen(ear, all(-30), 0.07).levels)).toBeGreaterThan(0.9)
  })
  it('hears quiet music as well as loud music', () => {
    const beat = (peak: number): number[] => {
      let ear = newEar()
      const seen: number[] = []
      for (let i = 0; i < 300; i++) {
        ear = hear(ear, all(i % 30 < 6 ? peak : peak - 20), FRAME, FLOOR)
        if (i > 150) seen.push(ear.levels[5])
      }
      return [Math.min(...seen), Math.max(...seen)]
    }
    const [low, high] = beat(-15)
    expect(high).toBeGreaterThan(0.95)
    expect(low).toBeLessThan(0.45)
    const quiet = beat(-60)
    expect(quiet[0]).toBeCloseTo(low, 1)
    expect(quiet[1]).toBeCloseTo(high, 1)
  })
  it('gets used to it when the music is turned down', () => {
    const loud = listen(newEar(), all(-15), 2)
    const down = listen(loud, all(-39), 1)
    expect(Math.max(...down.levels)).toBeLessThan(0.3)
    expect(Math.min(...listen(down, all(-39), 8).levels)).toBeGreaterThan(0.9)
  })
  it('leaves noise dark', () => {
    expect(Math.max(...listen(newEar(), all(-70), 5, -65).levels)).toBe(0)
    // Hiss next to loud bass.
    const loud = all(-90).with(3, -10)
    const { levels } = listen(newEar(), loud, 5)
    expect(levels[3]).toBeGreaterThan(0.95)
    expect(levels[20]).toBeLessThan(0.001)
  })
  it('does not depend on how often it listens', () => {
    const at = (rate: number): number => {
      let ear = newEar()
      for (let i = 0; i < rate; i++) ear = hear(ear, all(-30), 1 / rate, FLOOR)
      for (let i = 0; i < rate / 5; i++) ear = hear(ear, all(-120), 1 / rate, FLOOR)
      return ear.levels[0]
    }
    expect(at(30)).toBeCloseTo(at(120), 2)
  })
  it('stays between 0 and 1', () => {
    let ear = newEar()
    for (let i = 0; i < 500; i++) {
      ear = hear(ear, all(0).map((_, k) => ((i * 37 + k * 91) % 130) - 120), FRAME, FLOOR)
      expect(ear.levels.every((l) => l >= 0 && l <= 1)).toBe(true)
    }
  })
})

describe('fewer bands', () => {
  it('keeps the brightest of those it puts together', () => {
    const levels = Array<number>(BANDS).fill(0).with(9, 1)
    expect(merged(levels, 8)).toEqual([0, 0, 1, 0, 0, 0, 0, 0])
    expect(merged(levels, 1)).toEqual([1])
    expect(merged(levels, BANDS)).toEqual(levels)
  })
  it('leaves no band out when they do not divide evenly', () => {
    for (const count of [3, 5, 7, 12, 31, 40])
      for (let i = 0; i < BANDS; i++) expect(Math.max(...merged(Array<number>(BANDS).fill(0).with(i, 1), count))).toBe(1)
  })
})
