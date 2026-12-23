import { describe, expect, it } from 'vitest'
import { isValidItem, progressAt, showingAt } from '../src/shared/content'
import type { Item, Transition } from '../src/shared/content'

const item = (id: string, duration: number, transition: Transition = 'fade'): Item => ({
  id, duration, transition, content: { kind: 'color', color: '#ffffff' }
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
  it('reports progress for the playhead', () => {
    expect(progressAt(list, 15)).toBeCloseTo(0.25)
    expect(progressAt([], 3)).toBe(0)
  })
  it('refuses broken items from a file', () => {
    const has = (): boolean => false
    expect(isValidItem(list[0], has)).toBe(true)
    expect(isValidItem({ ...list[0], duration: 0 }, has)).toBe(false)
    expect(isValidItem({ ...list[0], content: { kind: 'image', imageId: 'x', name: '', fit: 'fill' } }, has)).toBe(false)
    expect(isValidItem({ ...list[0], content: { kind: 'effect', effect: 'nope' as never, color: '#ffffff', speed: 1, intensity: 1, size: 1 } }, has)).toBe(false)
  })
})
