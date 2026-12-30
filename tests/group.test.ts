import { describe, expect, it } from 'vitest'
import { EFFECTS, NEW_MIX, isSurfaceEffect, isValidItem, mixAt } from '../src/shared/content'
import type { Content, Item } from '../src/shared/content'
import { blocksOf, inGroup, restack, shownItems, tidyGroups } from '../src/shared/group'
import type { Group, Member } from '../src/shared/group'
import { STILL } from '../src/shared/react'

const effect = (more = {}): Content => ({ kind: 'effect', effect: 'waves', color: '#35c8ff', speed: 70, intensity: 60, size: 20, ...more })
const item = (id: string, content = effect()): Item => ({ id, content, duration: 10, transition: 'fade', layer: 0 })
const mask = (id: string, group: string | null, ...items: Item[]): Member => ({ id, group, items, reaction: STILL, exception: null })
const group = (id: string, ...items: Item[]): Group => ({ id, name: id, items, whole: false, reaction: STILL })

describe('groups', () => {
  it('show their content on every mask that has none of its own', () => {
    const doc = { masks: [mask('a', 'g'), mask('b', 'g', item('own')), mask('c', null)], groups: [group('g', item('shared'))] }
    expect(doc.masks.map((m) => shownItems(m, doc).map((i) => i.id))).toEqual([['shared'], ['own'], []])
  })
  it('can give every mask a different effect, with the same speed and size', () => {
    const masks = Array.from({ length: 35 }, (_, i) => mask(`m${i}`, 'g'))
    const doc = { masks, groups: [group('g', item('mix', effect({ mix: NEW_MIX + 7 })))] }
    const shown = masks.map((m) => shownItems(m, doc)[0].content as Extract<Content, { kind: 'effect' }>)
    expect(shown.every((c) => c.speed === 70 && c.size === 20 && c.mix === undefined)).toBe(true)
    // Neighbours never match, and none comes up much more often than another.
    expect(shown.every((c, i) => !i || (c.effect !== shown[i - 1].effect && c.color !== shown[i - 1].color))).toBe(true)
    const ordinary = EFFECTS.filter((e) => !isSurfaceEffect(e))
    for (const e of ordinary) expect([1, 2]).toContain(shown.filter((c) => c.effect === e).length)
    expect(shown).toEqual(masks.map((m) => shownItems(m, doc)[0].content))
    const again = { masks, groups: [group('g', item('mix', effect({ mix: NEW_MIX + 8 })))] }
    expect(shownItems(masks[0], again)).not.toEqual(shownItems(masks[0], doc))
    expect(new Set([1, 2, 3, 4, 5, 6].map((seed) => mixAt(seed, 0).effect)).size).toBeGreaterThan(2)
  })
  it('keep the effects they dealt before there were more of them', () => {
    const old = new Set(Array.from({ length: 36 }, (_, i) => mixAt(7, i).effect))
    expect([...old].sort()).toEqual([
      'edge', 'fire', 'flow', 'grid', 'kaleidoscope', 'lightning', 'pulse', 'smoke', 'stars', 'sweep', 'water', 'waves'
    ])
  })
  it('take masks in and let them go, and nothing changes what it shows by leaving', () => {
    const doc = {
      masks: [mask('a', 'g'), mask('b', 'g'), mask('c', 'g', item('own')), mask('d', null), mask('e', 'h'), mask('f', 'h'), mask('i', 'h')],
      groups: [group('g', item('shared')), group('h', item('other'))]
    }
    const next = inGroup(doc, 'g', ['a', 'c', 'd', 'e'])
    expect(next.masks.map((m) => m.group)).toEqual(['g', null, 'g', 'g', 'g', 'h', 'h'])
    const [, b, c, d, e] = next.masks
    expect(b.items.map((i) => i.content)).toEqual([effect()])
    expect(b.items[0].id).not.toBe('shared')
    expect(c.items.map((i) => i.id)).toEqual(['own'])
    expect([d.items, e.items]).toEqual([[], []])
    // A group with nothing to show yet does not blank out what joins it.
    const fresh = inGroup({ ...doc, groups: [...doc.groups, group('new')] }, 'new', ['e', 'f'])
    expect(fresh.masks[4].items.map((i) => i.content)).toEqual([effect()])
  })
  it('end when fewer than two masks are left', () => {
    const doc = { masks: [mask('a', 'g'), mask('b', 'h'), mask('c', 'h'), mask('d', 'gone')], groups: [group('g', item('x')), group('h'), group('empty')] }
    const next = tidyGroups(doc)
    expect(next.groups.map((g) => g.id)).toEqual(['h'])
    expect(next.masks.map((m) => m.group)).toEqual([null, 'h', 'h', null])
    expect(next.masks[0].items.length).toBe(1)
    expect(tidyGroups(next)).toBe(next)
  })
  it('keep their masks together, where the front one of them is', () => {
    const doc = { masks: [mask('a', 'g'), mask('b', null), mask('c', 'g'), mask('d', null)], groups: [group('g')] }
    expect(tidyGroups(doc).masks.map((m) => m.id)).toEqual(['b', 'a', 'c', 'd'])
    expect(tidyGroups(doc).groups).toEqual(doc.groups)
  })
  it('leave a mask with a reaction it can have alone', () => {
    const equalizer = { ...STILL, mode: 'equalizer', part: 'bass', direction: 'up', rest: 25 } as const
    const together = { ...STILL, mode: 'together', part: 'bass', rest: 25 }
    const masks = [mask('a', 'g'), mask('b', 'g'), { ...mask('c', 'g'), exception: 'off' as const }, mask('d', null)]
    const doc = { masks, groups: [{ ...group('g'), reaction: equalizer }, group('h')] }
    const next = inGroup(doc, 'h', ['a', 'c', 'd'])
    expect(next.masks.map((m) => m.reaction)).toEqual([together, STILL, STILL, STILL])
    expect(next.masks.map((m) => m.exception)).toEqual([null, null, null, null])
    // The last one of a group is left alone as well.
    expect(tidyGroups(next).masks.map((m) => [m.id, m.group, m.reaction.mode])).toContainEqual(['b', null, 'together'])
    expect(inGroup(doc, 'g', ['a', 'b', 'c', 'd']).masks.slice(0, 3)).toEqual(masks.slice(0, 3))
  })
  it('are checked when read from a file', () => {
    const ok = (content: Content): boolean => isValidItem(item('a', content), () => true)
    expect(ok(effect({ mix: 12 }))).toBe(true)
    expect(ok(effect({ mix: 'x' }))).toBe(false)
  })
})

describe('the order of masks', () => {
  // From the back to the front.
  const masks = [mask('a', null), mask('b', 'g'), mask('c', 'g'), mask('d', 'g'), mask('e', null)]
  const after = (ids: string[], place: number): string => restack(masks, ids, place).map((m) => m.id).join('')
  it('is listed from the front, with groups as one', () => {
    expect(blocksOf(masks).map((b) => b.map((m) => m.id).join(''))).toEqual(['e', 'dcb', 'a'])
  })
  it('changes for a mask, or a whole group', () => {
    expect(after(['a'], 0)).toBe('bcdea')
    expect(after(['a'], 1)).toBe('bcdae')
    expect(after(['e'], 99)).toBe('eabcd')
    expect(after(['b', 'c', 'd'], 0)).toBe('aebcd')
    expect(after(['b', 'c', 'd'], 2)).toBe('bcdae')
  })
  it('changes inside a group without anything leaving it', () => {
    expect(after(['b'], 0)).toBe('acdbe')
    expect(after(['d'], 9)).toBe('adbce')
    expect(after(['c'], -1)).toBe('abdce')
  })
  it('stays the same list when nothing moves', () => {
    expect(restack(masks, ['e'], -1)).toBe(masks)
    expect(restack(masks, ['c'], 1)).toBe(masks)
    expect(restack(masks, ['b', 'c', 'd'], 1)).toBe(masks)
    expect(restack(masks, ['gone'], 0)).toBe(masks)
  })
})
