/** How finely the sound is split, from the lowest tones to the highest. */
export const BANDS = 32
const LOWEST = 40
const HIGHEST = 16000

/** Nothing is quieter than this. */
const SILENCE = -120
/** Decibels between dark and fully lit. */
const RANGE = 24
/** A band that is this much quieter than the loudest one stays dimmer, so that hiss does not light up. */
const SPREAD = 26
/** How fast the ear gets used to quieter music, in decibels a second. */
const ADAPT = 3
/** Seconds to follow a sound that gets louder, or quieter. */
const RISE = 0.015
const FALL = 0.22
/** Seconds to get used to louder music. */
const STARTLE = 0.08
/** Decibels above the noise at which a sound counts in full. */
const CLEAR = 12

/** Where each band begins and the last one ends, in hertz. Every band spans the same musical interval. */
export const BAND_EDGES: number[] = Array.from({ length: BANDS + 1 }, (_, i) => LOWEST * (HIGHEST / LOWEST) ** (i / BANDS))

export type Range = 'bass' | 'mid' | 'treble'

/** Which part of the music a band belongs to. */
export function rangeOf(band: number): Range {
  const middle = Math.sqrt(BAND_EDGES[band] * BAND_EDGES[band + 1])
  return middle < 250 ? 'bass' : middle < 3000 ? 'mid' : 'treble'
}

/** How loud each band is, in decibels. `spectrum` has the decibels of evenly spaced tones, from 0 hertz to half the sample rate. */
export function loudness(spectrum: Float32Array, sampleRate: number): number[] {
  const step = sampleRate / 2 / spectrum.length
  return BAND_EDGES.slice(1).map((end, band) => {
    const [from, to] = [BAND_EDGES[band] / step, end / step]
    let power = 0
    // Low bands are narrower than one step and get their share of it.
    for (let i = Math.round(from); i <= Math.round(to) && i < spectrum.length; i++) {
      const share = Math.min(to, i + 0.5) - Math.max(from, i - 0.5)
      if (share > 0) power += share * 10 ** (spectrum[i] / 10)
    }
    return power > 0 ? Math.max(10 * Math.log10(power), SILENCE) : SILENCE
  })
}

/** Seconds for light to fade, for a setting from 0, right away, to 100, slowly. */
export const fallOf = (fade: number): number => FALL * 6 ** ((fade - 50) / 50)

/** What has been heard so far. */
export interface Ear {
  /** How much each band is lit, 0..1. */
  levels: number[]
  /** How loud each band gets in this music, in decibels. */
  tops: number[]
}

export const newEar = (): Ear => ({ levels: Array<number>(BANDS).fill(0), tops: Array<number>(BANDS).fill(SILENCE) })

const share = (v: number): number => Math.min(Math.max(v, 0), 1)
const towards = (from: number, to: number, seconds: number, pace: number): number => to + (from - to) * Math.exp(-seconds / pace)

/**
 * Hears the next moment. Every band is measured against how loud it gets in this music, so quiet music lights up as
 * much as loud music does. Below `floor`, in decibels, it is only noise. `fall` is how many seconds light takes to fade.
 */
export function hear(ear: Ear, loud: number[], seconds: number, floor: number, fall = FALL): Ear {
  const tops = ear.tops.map((top, i) => (loud[i] > top ? towards(Math.max(top, floor), loud[i], seconds, STARTLE) : Math.max(top - ADAPT * seconds, SILENCE)))
  const quietest = Math.max(floor, Math.max(...tops) - SPREAD)
  const levels = ear.levels.map((level, i) => {
    const now = share(1 + (loud[i] - Math.max(tops[i], quietest)) / RANGE) * share((loud[i] - floor) / CLEAR)
    return towards(level, now, seconds, now > level ? RISE : fall)
  })
  return { levels, tops }
}

/** Fewer, wider bands. Each is as bright as the brightest it is made of. */
export const merged = (levels: number[], count: number): number[] =>
  Array.from({ length: count }, (_, i) =>
    Math.max(...levels.slice(Math.floor((i * levels.length) / count), Math.max(Math.ceil(((i + 1) * levels.length) / count), 1)))
  )
