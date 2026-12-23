import { describe, expect, it } from 'vitest'
import { reliefFrom, sampleRelief } from '../src/shared/relief'

const W = 120
const H = 90
const map = (f: (x: number, y: number) => number): Float32Array =>
  Float32Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)))
const everywhere = new Uint8Array(W * H).fill(1)
const at = (relief: Float32Array, x: number, y: number): number[] => [...relief.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)]

const dome = (x: number, y: number): number => Math.sqrt(Math.max(60 ** 2 - (x - 60) ** 2 - (y - 45) ** 2, 0)) / 20

describe('relief', () => {
  it('calls a flat wall flat, however it is turned, right up to the border', () => {
    const relief = reliefFrom(map((x, y) => 3 + x * 0.02 - y * 0.01), everywhere, W, H)
    for (const [x, y] of [[60, 45], [0, 0], [119, 89], [0, 60]]) {
      const [nx, ny] = at(relief, x, y)
      expect(Math.hypot(nx, ny)).toBeLessThan(0.02)
    }
    expect(at(relief, 110, 5)[2]).toBeGreaterThan(at(relief, 10, 80)[2])
  })

  it('does not turn the unevenness of a flat wall into bumps', () => {
    const relief = reliefFrom(map((x, y) => 3 + x * 0.02 + 0.01 * Math.sin(x * 0.4) * Math.cos(y * 0.5)), everywhere, W, H)
    let steepest = 0
    for (let i = 0; i < W * H; i++) steepest = Math.max(steepest, Math.hypot(relief[i * 4], relief[i * 4 + 1]))
    expect(steepest).toBeLessThan(0.35)
  })

  it('faces outward on the sides of a dome: right is right and up is up', () => {
    const relief = reliefFrom(map(dome), everywhere, W, H)
    expect(at(relief, 90, 45)[0]).toBeGreaterThan(0.1)
    expect(at(relief, 30, 45)[0]).toBeLessThan(-0.1)
    expect(at(relief, 60, 20)[1]).toBeGreaterThan(0.1)
    expect(at(relief, 60, 70)[1]).toBeLessThan(-0.1)
    expect(Math.hypot(...at(relief, 60, 45).slice(0, 2))).toBeLessThan(0.1)
    expect(at(relief, 60, 45)[2]).toBeGreaterThan(0.95)
  })

  it('ignores the background, even right at the edge of the mask', () => {
    const inside = Uint8Array.from({ length: W * H }, (_, i) => (i % W >= 40 && i % W < 80 ? 1 : 0))
    const wall = (x: number): number => (x >= 40 && x < 80 ? 5 : 1)
    const relief = reliefFrom(map(wall), inside, W, H)
    for (const x of [40, 41, 60, 79]) expect(Math.abs(at(relief, x, 45)[0])).toBeLessThan(0.02)
    expect(at(relief, 60, 45)[3]).toBe(1)
    expect(at(relief, 10, 45)[3]).toBe(0)
  })

  it('is flat where there is next to nothing to read', () => {
    const relief = reliefFrom(map(dome), new Uint8Array(W * H), W, H)
    expect(at(relief, 90, 45)).toEqual([0, 0, 0.5, 0])
    expect(reliefFrom(map(() => 2), everywhere, W, H).every(Number.isFinite)).toBe(true)
  })

  it('has a made-up object to show effects on', () => {
    const { data, width, height } = sampleRelief()
    expect(data.length).toBe(width * height * 4)
    expect(data.every(Number.isFinite)).toBe(true)
  })
})
