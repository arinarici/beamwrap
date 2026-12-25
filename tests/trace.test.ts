import { describe, expect, it } from 'vitest'
import { emptyLayers, signedDistance } from '../src/shared/mask'
import { circle, corner, fillShapes, rectangle } from '../src/shared/shape'
import type { PenPoint } from '../src/shared/shape'
import { clockwise, readSvg, writeSvg } from '../src/shared/svg'
import type { SvgMask } from '../src/shared/svg'
import { signedArea, trace } from '../src/shared/trace'

const size = { width: 400, height: 300 }
const fill = (outlines: PenPoint[][]): Uint8Array => fillShapes(outlines.map((points, i) => ({ id: `${i}`, points })), size.width, size.height)
const field = (auto: Uint8Array) => signedDistance({ ...emptyLayers(size.width, size.height), auto })
const without = (a: Uint8Array, b: Uint8Array): Uint8Array => a.map((v, i) => (b[i] ? 0 : v))
const count = (a: Uint8Array): number => a.reduce((sum, v) => sum + v, 0)
const differ = (a: Uint8Array, b: Uint8Array): number => a.reduce((sum, v, i) => sum + (v === b[i] ? 0 : 1), 0)
const mask = (outlines: PenPoint[][], more: Partial<SvgMask> = {}): SvgMask => ({ name: 'Mask 1', color: '#ff0000', group: null, outlines, ...more })

describe('tracing a mask', () => {
  it('finds outer edges clockwise and holes the other way', () => {
    const ring = without(fill([circle({ x: 50, y: 40, width: 200, height: 200 })]), fill([circle({ x: 110, y: 100, width: 80, height: 80 })]))
    const lines = trace(field(ring), 0)
    expect(lines.map((l) => Math.sign(signedArea(l))).sort()).toEqual([-1, 1])
    expect(Math.abs(lines.reduce((sum, l) => sum + signedArea(l), 0) / count(ring) - 1)).toBeLessThan(0.01)
    expect(lines.every((l) => l.length < 60)).toBe(true)
  })
  it('keeps pieces apart, and drops specks', () => {
    const pixels = fill([rectangle({ x: 10, y: 10, width: 50, height: 50 }), rectangle({ x: 100, y: 10, width: 50, height: 50 }), rectangle({ x: 200, y: 200, width: 1, height: 1 })])
    expect(trace(field(pixels), 0)).toHaveLength(2)
  })
  it('ends at the border of the photo, also when grown', () => {
    for (const grow of [0, 20]) {
      const [line, ...rest] = trace(field(fill([rectangle({ x: 0, y: 0, width: 400, height: 100 })])), grow)
      expect(rest).toEqual([])
      const [xs, ys] = [line.map((p) => p.x), line.map((p) => p.y)]
      const ends = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
      ends.forEach((v, i) => expect(v).toBeCloseTo([0, 0, 400, 100 + grow][i], 3))
    }
  })
  it('grows and shrinks', () => {
    const pixels = field(fill([rectangle({ x: 100, y: 100, width: 100, height: 100 })]))
    const areas = [-10, 0, 10].map((grow) => signedArea(trace(pixels, grow)[0]))
    // Its corners are round when grown. Leaving out points may move a side by half a pixel.
    const expected = [6400, 10000, 14000 + Math.PI * 100]
    areas.forEach((area, i) => expect(Math.abs(area - expected[i])).toBeLessThan(2 * Math.sqrt(expected[i])))
    expect(trace(pixels, -60)).toEqual([])
  })
})

describe('writing an SVG', () => {
  it('is as large as the file of the photo, and comes back to the same place', () => {
    const file = { width: 1600, height: 1200 }
    const curved = circle({ x: 40, y: 50, width: 120, height: 90 })
    const text = writeSvg([mask([curved])], size, file)
    expect(text).toContain('width="1600" height="1200" viewBox="0 0 1600 1200"')
    const { outlines, fits } = readSvg(text, size)
    expect(fits).toBe(true)
    expect(outlines[0].points[0]).toHaveLength(4)
    outlines[0].points[0].forEach((p, i) => {
      expect(p.x).toBeCloseTo(curved[i].x, 1)
      expect(p.out!.y).toBeCloseTo(curved[i].out!.y, 1)
    })
    // The same drawing over the full-size file.
    const [large] = readSvg(text, file).outlines
    expect(Math.max(...large.points[0].map((p) => p.x))).toBeCloseTo(640, 0)
  })
  it('brings back a traced mask with a hole', () => {
    const ring = without(fill([circle({ x: 50, y: 40, width: 200, height: 200 })]), fill([circle({ x: 110, y: 100, width: 80, height: 80 })]))
    const text = writeSvg([mask(trace(field(ring), 0).map((l) => l.map(corner)))], size, { width: 1000, height: 750 })
    const [{ points, holes }] = readSvg(text, size).outlines
    expect([points.length, holes.length]).toEqual([1, 1])
    expect(differ(without(fill(points), fill(holes)), ring) / count(ring)).toBeLessThan(0.01)
  })
  it('keeps overlapping shapes of one mask filled, whichever way they were drawn', () => {
    const shapes = [rectangle({ x: 20, y: 20, width: 100, height: 100 }), rectangle({ x: 40, y: 40, width: 40, height: 40 }).reverse()]
    const [{ points, holes }] = readSvg(writeSvg([mask(shapes.map(clockwise))], size, size), size).outlines
    expect(holes).toEqual([])
    expect(count(fill(points))).toBe(10000)
  })
  it('keeps names, groups and their order', () => {
    const at = (x: number): PenPoint[][] => [rectangle({ x, y: 10, width: 20, height: 20 })]
    const shelf = { name: 'Üst raf & "yan"' }
    const text = writeSvg([
      mask(at(10), { name: 'Wall' }), mask(at(40), { name: 'Red <book>', group: shelf }), mask(at(70), { name: 'Red <book>', group: shelf }), mask(at(100), { name: '3 cups' })
    ], size, size)
    const ids = [...text.matchAll(/ id="([^"]*)"/g)].map((m) => m[1])
    expect(ids).toEqual(['Wall', 'Üst_raf_yan_', 'Red_book_', 'Red_book__2', '_3_cups'])
    const { outlines } = readSvg(text, size)
    expect(outlines.map((o) => [o.name, o.group?.name])).toEqual([
      ['Wall', undefined], ['Red <book>', 'Üst raf & "yan"'], ['Red <book>', 'Üst raf & "yan"'], ['3 cups', undefined]
    ])
  })
})
