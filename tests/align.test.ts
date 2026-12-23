import { describe, expect, it } from 'vitest'
import { leaderOf, relink, surfaceOf } from '../src/shared/align'
import type { Aligned } from '../src/shared/align'
import { ADD, drawnOn, emptyLayers } from '../src/shared/mask'
import type { MaskLayers } from '../src/shared/mask'
import { fittedSurface } from '../src/shared/surface'

const surface = (width: number) => fittedSurface({ width, height: 100 }, { width: 1920, height: 1080 })
const shared = surface(100)
const guitar = surface(200)
const mask = (id: string, own: Aligned['own'] = null, follows: string | null = null): Aligned => ({ id, own, follows })
const links = (masks: Aligned[]): string[] => masks.map((m) => `${m.id}:${m.own ? 'own' : (m.follows ?? 'shared')}`)

describe('masks that move together', () => {
  const masks = [mask('a', guitar), mask('b', null, 'a'), mask('c', null, 'a'), mask('d')]

  it('use the alignment of the mask they follow', () => {
    expect(masks.map((m) => leaderOf(m, masks)?.id ?? null)).toEqual(['a', 'a', 'a', null])
    expect(masks.map((m) => surfaceOf(m, { masks, shared }))).toEqual([guitar, guitar, guitar, shared])
    const lost = mask('e', null, 'gone')
    expect(surfaceOf(lost, { masks: [lost], shared })).toBe(shared)
  })
  it('stay where they are when that mask is deleted', () => {
    const after = relink(masks, masks.slice(1))
    expect(links(after)).toEqual(['b:own', 'c:b', 'd:shared'])
    expect(after[0].own).toBe(guitar)
  })
  it('go along when that mask follows something else', () => {
    const withAll = [mask('a'), ...masks.slice(1)]
    expect(links(relink(masks, withAll))).toEqual(['a:shared', 'b:shared', 'c:shared', 'd:shared'])
    const withD = [mask('a', null, 'd'), masks[1], masks[2], mask('d', shared)]
    expect(links(relink(masks, withD))).toEqual(['a:d', 'b:d', 'c:d', 'd:own'])
  })
  it('are left alone by any other change', () => {
    for (const [i, m] of relink(masks, masks).entries()) expect(m).toBe(masks[i])
    expect(links(relink([], [mask('x', null, 'gone')]))).toEqual(['x:shared'])
  })
})

describe('the object a mask is drawn on', () => {
  const area = (x0: number, y0: number, x1: number, y1: number): MaskLayers => {
    const m = emptyLayers(40, 30)
    return { ...m, edits: m.edits.map((_, i) => (i % 40 >= x0 && i % 40 < x1 && Math.floor(i / 40) >= y0 && Math.floor(i / 40) < y1 ? ADD : 0)) }
  }
  const wall = { id: 'wall', layers: area(0, 0, 40, 25) }
  const box = { id: 'box', layers: area(10, 5, 20, 20) }

  it('is the smallest mask that covers most of it', () => {
    expect(drawnOn(area(12, 8, 15, 12), [wall, box])?.id).toBe('box')
    expect(drawnOn(area(17, 8, 22, 12), [box, wall])?.id).toBe('box')
    expect(drawnOn(area(19, 8, 24, 12), [box, wall])?.id).toBe('wall')
    expect(drawnOn(area(0, 26, 5, 30), [wall, box])).toBeNull()
    expect(drawnOn(emptyLayers(40, 30), [wall, box])).toBeNull()
  })
})
