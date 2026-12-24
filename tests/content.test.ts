import { describe, expect, it } from 'vitest'
import { canTurn, isValidItem, moveItemTo, raiseLayer, rowsOf, showingAt, usesRelief } from '../src/shared/content'
import type { Item, Transition } from '../src/shared/content'

const item = (id: string, duration: number, transition: Transition = 'fade'): Item => ({
  id, duration, transition, layer: 0, content: { kind: 'color', color: '#ffffff' }
})
const list = [item('a', 4), item('b', 6), item('c', 2, 'cut')]

describe('sequence', () => {
  it('shows nothing without items and a single item forever', () => {
    expect(showingAt([], 5, null)).toBeNull()
    expect(showingAt([list[0]], 500, null)).toMatchObject({ item: { id: 'a' }, local: 500, reveal: 1, from: null })
  })
  it('plays in order and loops', () => {
    const ids = [0, 3.9, 4, 9.9, 10, 11.9, 12, 16, 22].map((t) => showingAt(list, t, null)!.item.id)
    expect(ids).toEqual(['a', 'a', 'b', 'b', 'c', 'c', 'a', 'b', 'c'])
  })
  it('blends from the previous item, except at the very start and for cuts', () => {
    expect(showingAt(list, 0.5, null)!.from).toBeNull()
    expect(showingAt(list, 4.5, null)).toMatchObject({ reveal: 0.5, from: { item: { id: 'a' }, local: 4.5 } })
    expect(showingAt(list, 5.1, null)).toMatchObject({ reveal: 1, from: null })
    expect(showingAt(list, 10.1, null)!.from).toBeNull()
    expect(showingAt(list, 12.25, null)).toMatchObject({ reveal: 0.25, from: { item: { id: 'c' } } })
  })
  it('holds the item being edited', () => {
    expect(showingAt(list, 0, 'c')).toMatchObject({ item: { id: 'c' }, from: null })
    expect(showingAt(list, 0, 'gone')!.item.id).toBe('a')
  })
  it('refuses broken items from a file', () => {
    const has = (): boolean => false
    expect(isValidItem(list[0], has)).toBe(true)
    expect(isValidItem({ ...list[0], duration: 0 }, has)).toBe(false)
    expect(isValidItem({ ...list[0], content: { kind: 'image', imageId: 'x', name: '', fit: 'fill' } }, has)).toBe(false)
    expect(isValidItem({ ...list[0], content: { kind: 'effect', effect: 'nope' as never, color: '#ffffff', speed: 1, intensity: 1, size: 1 } }, has)).toBe(false)
    const text = { kind: 'text' as const, text: 'a', font: 'b', color: '#ffffff', size: 1, scroll: 'off' as const, speed: 1 }
    expect(isValidItem({ ...list[0], content: { ...text, turn: -90 } }, has)).toBe(true)
    expect(isValidItem({ ...list[0], content: { ...text, turn: 500 } }, has)).toBe(false)
    expect(isValidItem({ ...list[0], content: { ...text, face: 'Futura-Bold', spacing: -10, side: 'left' } }, has)).toBe(true)
    expect(isValidItem({ ...list[0], content: { ...text, x: -0.2, y: 1.1 } }, has)).toBe(true)
    expect(isValidItem({ ...list[0], content: { ...text, scroll: 'up' } }, has)).toBe(true)
    expect(isValidItem({ ...list[0], content: { ...text, spacing: NaN } }, has)).toBe(false)
    expect(isValidItem({ ...list[0], content: { ...text, y: 'up' as never } }, has)).toBe(false)
    expect(isValidItem({ ...list[0], content: { ...text, side: 'up' as never } }, has)).toBe(false)
    const fire = { kind: 'effect' as const, effect: 'fire' as const, color: '#ffffff', speed: 1, intensity: 1, size: 1 }
    expect(isValidItem({ ...list[0], content: { ...fire, turn: 90 } }, has)).toBe(true)
    expect(isValidItem({ ...list[0], content: { ...fire, turn: 181 } }, has)).toBe(false)
  })
  it('takes pictures that repeat, run and have a color of their own', () => {
    const video = { kind: 'video' as const, path: 'a.mp4', name: 'a', fit: 'fill' as const }
    const valid = (look: object): boolean => isValidItem({ ...list[0], content: { ...video, ...look } }, () => false)
    for (const look of [{ tiles: 1 }, { tiles: 20, runX: -100, runY: 100 }, { runX: 0 }, { color: '#ff0000' }]) expect(valid(look)).toBe(true)
    for (const look of [{ tiles: 0 }, { tiles: 2.5 }, { tiles: 21 }, { runX: 101 }, { runY: NaN }, { color: 'red' }]) expect(valid(look)).toBe(false)
  })
  it('reads the shape of an object only for what shows it', () => {
    const video = { kind: 'video' as const, path: 'a.mp4', name: 'a', fit: 'fill' as const }
    const valid = (relief?: number, shade?: number): boolean =>
      isValidItem({ ...list[0], content: { ...video, relief, shade } }, () => false)
    expect([valid(), valid(0, 100), valid(70)]).toEqual([true, true, true])
    expect([valid(101), valid(0, -1), valid('a' as never)]).toEqual([false, false, false])
    expect([{}, { relief: 0, shade: 0 }, { relief: 1 }, { shade: 1 }].map((c) => usesRelief({ ...video, ...c }))).toEqual([false, false, true, true])
    const effect = { kind: 'effect' as const, color: '#ffffff', speed: 1, intensity: 1, size: 1 }
    expect(usesRelief({ ...effect, effect: 'fire' })).toBe(false)
    expect(usesRelief({ ...effect, effect: 'fire', relief: 5 })).toBe(true)
    expect(usesRelief({ ...effect, effect: 'chrome', relief: 0 })).toBe(true)
  })
  it('turns every effect except the ones that go along the edge', () => {
    const effect = { kind: 'effect' as const, effect: 'edge' as const, color: '#ffffff', speed: 1, intensity: 1, size: 1 }
    expect(canTurn(effect)).toBe(false)
    expect(canTurn({ ...effect, mix: 3 })).toBe(true)
    expect(canTurn({ ...effect, effect: 'fire' })).toBe(true)
    expect(canTurn({ kind: 'color', color: '#ffffff' })).toBe(false)
  })
})

describe('layers', () => {
  const on = (id: string, layer: number): Item => ({ ...item(id, 5), layer })
  const items = [on('a', 0), on('b', 0), on('c', 2), on('d', 2)]
  const layout = (list: Item[]): string[] => rowsOf(list).map((r) => r.map((i) => i.id).join(''))

  it('lists layers from the bottom up', () => {
    expect(layout(items)).toEqual(['ab', 'cd'])
  })
  it('reorders within a layer and moves between layers', () => {
    expect(layout(moveItemTo(items, 'a', 0, 1))).toEqual(['ba', 'cd'])
    expect(layout(moveItemTo(items, 'a', 2, 1))).toEqual(['b', 'cad'])
    expect(layout(moveItemTo([on('a', 0), on('b', 1)], 'b', 0, 9))).toEqual(['ab'])
    expect(moveItemTo(items, 'b', 0, 1)).toBe(items)
  })
  it('raises a layer above the next one', () => {
    expect(layout(raiseLayer(items, 0))).toEqual(['cd', 'ab'])
    expect(raiseLayer(items, 2)).toBe(items)
  })
})
