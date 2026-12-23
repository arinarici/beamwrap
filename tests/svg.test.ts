import { describe, expect, it } from 'vitest'
import type { Pt } from '../src/shared/geometry'
import { fillShapes, flatten } from '../src/shared/shape'
import type { PenPoint } from '../src/shared/shape'
import { readSvg } from '../src/shared/svg'
import type { SvgOutline } from '../src/shared/svg'

const photo = { width: 1000, height: 1000 }
const wrap = (inside: string, box = '0 0 1000 1000'): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inside}</svg>`
const outlines = (inside: string): SvgOutline[] => readSvg(wrap(inside), photo).outlines
const spots = (points: PenPoint[]): number[][] => points.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10])
const area = (points: PenPoint[]): number => fillShapes([{ id: 'a', points }], 1000, 1000).reduce((a, b) => a + b, 0)
const box = (points: PenPoint[]): number[] => {
  const line = flatten(points)
  const side = (k: 'x' | 'y', f: (...n: number[]) => number): number => Math.round(f(...line.map((p: Pt) => p[k])))
  return [side('x', Math.min), side('y', Math.min), side('x', Math.max), side('y', Math.max)]
}

describe('reading an SVG', () => {
  it('turns every kind of shape into an outline', () => {
    const [polygon, rect, circle, ellipse, round] = outlines(`
      <polygon points="10,10 90 10, 90,60 10,60"/>
      <rect x="100" y="100" width="50" height="20"/>
      <circle cx="300" cy="300" r="100"/>
      <ellipse cx="600" cy="300" rx="100" ry="50"/>
      <rect x="100" y="500" width="200" height="100" rx="20"/>`)
    expect(spots(polygon.points[0])).toEqual([[10, 10], [90, 10], [90, 60], [10, 60]])
    expect(spots(rect.points[0])).toEqual([[100, 100], [150, 100], [150, 120], [100, 120]])
    expect(circle.points[0].length).toBe(4)
    expect(Math.abs(area(circle.points[0]) / (Math.PI * 10000) - 1)).toBeLessThan(0.01)
    expect(box(ellipse.points[0])).toEqual([500, 250, 700, 350])
    expect(box(round.points[0])).toEqual([100, 500, 300, 600])
    expect(area(round.points[0])).toBeLessThan(20000 - 200)
  })
  it('follows path commands, absolute and relative, written tightly', () => {
    const square = [[10, 10], [60, 10], [60, 60], [10, 60]]
    for (const d of [
      'M10 10 L60 10 L60 60 L10 60 Z', 'M10,10H60V60H10z', 'm10 10h50v50h-50z', 'M10 10 60 10 60 60 10 60', 'm10 10 50 0 0 50-50 0z',
      'M10 10L60 10L60 60L10 60L10 10Z'
    ]) expect(spots(outlines(`<path d="${d}"/>`)[0].points[0]), d).toEqual(square)
    expect(spots(outlines('<path d="M.5.5l10.5.5-1e1 20z"/>')[0].points[0])).toEqual([[0.5, 0.5], [11, 1], [1, 21]])
  })
  it('keeps curves as curves', () => {
    const [blob] = outlines('<path d="M100 200 C100 100 300 100 300 200 S100 300 100 200Z"/>')
    expect(blob.points[0].length).toBe(2)
    expect(blob.points[0][0].out).toEqual({ x: 0, y: -100 })
    expect(blob.points[0][1].in).toEqual({ x: 0, y: -100 })
    expect(blob.points[0][1].smooth).toBe(true)
    const [quadratic] = outlines('<path d="M100 100 Q200 0 300 100 T500 100 L500 200 L100 200Z"/>')
    expect(box(quadratic.points[0])).toEqual([100, 50, 500, 200])
    const [half] = outlines('<path d="M100 100 A50 50 0 0 1 200 100 Z"/>')
    expect(box(half.points[0])).toEqual([100, 50, 200, 100])
    expect(box(outlines('<path d="M100 100 a50 50 0 01100 0z"/>')[0].points[0])).toEqual([100, 50, 200, 100])
  })
  it('applies transforms, also those of the groups around a shape', () => {
    const [a] = outlines('<g transform="translate(100 50)"><g transform="scale(2)"><rect x="10" y="10" width="20" height="10"/></g></g>')
    expect(spots(a.points[0])).toEqual([[120, 70], [160, 70], [160, 90], [120, 90]])
    const [b] = outlines('<rect x="0" y="0" width="20" height="10" transform="translate(100,100) rotate(90)"/>')
    expect(spots(b.points[0])).toEqual([[100, 100], [100, 120], [90, 120], [90, 100]])
    const [c] = outlines('<rect width="10" height="10" transform="rotate(180 50 50)"/>')
    expect(spots(c.points[0])).toEqual([[100, 100], [90, 100], [90, 90], [100, 90]])
    const [d] = outlines('<circle cx="10" cy="10" r="10" transform="matrix(3 0 0 1 0 0)"/>')
    expect(box(d.points[0])).toEqual([0, 0, 60, 20])
  })
  it('stretches the drawing over the photo, and says when their proportions differ', () => {
    const wide = { width: 1440, height: 1920 }
    const shape = '<rect x="150" y="200" width="150" height="200"/>'
    const same = readSvg(wrap(shape, '0 0 1500 2000'), wide)
    expect(spots(same.outlines[0].points[0])[0]).toEqual([144, 192])
    expect(same.fits).toBe(true)
    // Some AIs count from 0 to 1000 in both directions, whatever the picture is like.
    const normal = readSvg(wrap(shape, '0 0 1000 1000'), wide)
    expect(spots(normal.outlines[0].points[0])[0]).toEqual([216, 384])
    expect(normal.fits).toBe(false)
    const moved = readSvg(wrap(shape, '100 100 1000 1000'), photo)
    expect(spots(moved.outlines[0].points[0])[0]).toEqual([50, 100])
    const sized = readSvg(`<svg width="2000px" height="2000">${shape}</svg>`, photo)
    expect(spots(sized.outlines[0].points[0])[0]).toEqual([75, 100])
    expect(spots(readSvg(`<svg>${shape}</svg>`, photo).outlines[0].points[0])[0]).toEqual([150, 200])
  })
  it('names masks and puts them in groups', () => {
    const r = (id: string): string => `<rect id="${id}" x="10" y="10" width="50" height="50"/>`
    const list = outlines(`
      <g id="ust-raf">${r('Carl 3')}${r('kara_kitap')}</g>
      <g inkscape:label="Orta raf" id="g12"><rect data-name="Nutuk" x="1" y="1" width="9" height="9"/><rect x="1" y="1" width="9" height="9"><title>Tom &amp; Jerry</title></rect></g>
      <g id="yalniz">${r('polygon-7')}</g>${r('path12')}`)
    expect(list.map((o) => [o.name, o.group?.name])).toEqual([
      ['Carl 3', 'Ust raf'], ['Kara kitap', 'Ust raf'], ['Nutuk', 'Orta raf'], ['Tom & Jerry', 'Orta raf'], [null, undefined], [null, undefined]
    ])
    expect(list[0].group).toBe(list[1].group)
    // A layer around everything is not worth more than the groups inside it, and one mask is no group.
    const nested = outlines(`<g id="Layer_1"><g id="a">${r('x')}${r('y')}</g>${r('z')}</g>`)
    expect(nested.map((o) => o.group?.name ?? null)).toEqual(['A', 'A', null])
  })
  it('understands what an AI wraps around its answer, and small mistakes in it', () => {
    const text = `Here is the SVG:\n\n\`\`\`svg\n<?xml version="1.0"?>\n<!-- 2 > 1 -->\n<svg viewBox='0 0 1000 1000'>
      <polygon id="Tom & Jerry" points='10,10 20,10 20,20'/>\n</svg>\n\`\`\`\nLet me know!`
    const { outlines } = readSvg(text, photo)
    expect(outlines.map((o) => o.name)).toEqual(['Tom & Jerry'])
  })
  it('leaves out what is not an outline', () => {
    const list = outlines(`
      <defs><clipPath id="c"><rect width="50" height="50"/></clipPath><path d="M0 0h9v9z"/></defs>
      <style>.a > .b { fill: red }</style>
      <rect width="1000" height="1000" fill="#fff"/>
      <image href="photo.jpg" width="1000" height="1000"/><text x="5" y="5">Hi</text>
      <line x1="0" y1="0" x2="10" y2="10"/><path d="M10 10 L20 20"/><polygon points="1,1 1,1 1,1"/>
      <g display="none"><rect width="50" height="50"/></g><rect style="display:none" width="50" height="50"/>
      <polygon id="ok" points="10,10 90,10 90,60"/>`)
    expect(list.map((o) => o.name)).toEqual(['Ok'])
    expect(readSvg('<p>no drawing here</p>', photo).outlines).toEqual([])
    expect(readSvg(wrap('<path d="M nonsense"/><polygon/>'), photo).outlines).toEqual([])
    // Alone, a shape over the whole picture is the outline.
    expect(outlines('<rect width="1000" height="1000"/>').length).toBe(1)
  })
  it('cuts holes out of a path', () => {
    const ring = (inner: string, more = ''): SvgOutline => outlines(`<path ${more} d="M100 100H300V300H100Z ${inner}"/>`)[0]
    const against = ring('M150 150V250H250V150Z')
    expect([against.points.length, against.holes.length]).toEqual([1, 1])
    const along = 'M150 150H250V250H150Z'
    expect(ring(along).holes.length).toBe(0)
    expect(ring(along, 'fill-rule="evenodd"').holes.length).toBe(1)
    expect(ring(along, 'style="fill-rule:evenodd"').holes.length).toBe(1)
    const apart = ring('M500 500V600H600V500Z')
    expect([apart.points.length, apart.holes.length]).toEqual([2, 0])
  })
})
