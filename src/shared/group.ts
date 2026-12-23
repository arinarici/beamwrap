import { mixAt } from './content'
import type { Item } from './content'

/** Masks that show the same content, unless they have some of their own. */
export interface Group {
  id: string
  name: string
  items: Item[]
  /** One picture across all its masks, instead of one in each. */
  whole: boolean
}

/** The part of a mask that says what it shows. */
export interface Member {
  id: string
  /** Id of its group. */
  group: string | null
  /** Its own content. */
  items: Item[]
}

interface Grouped<M extends Member> {
  masks: M[]
  groups: Group[]
}

export const membersOf = <M extends Member>(id: string, masks: M[]): M[] => masks.filter((m) => m.group === id)

/** The group whose content this mask shows, if it shows a group's. */
export function shownGroup<M extends Member>(mask: M, groups: Group[]): Group | null {
  if (mask.items.length) return null
  return groups.find((g) => g.id === mask.group && g.items.length) ?? null
}

export function shownItems<M extends Member>(mask: M, { masks, groups }: Grouped<M>): Item[] {
  const group = shownGroup(mask, groups)
  if (!group) return mask.items
  if (!group.items.some((i) => i.content.kind === 'effect' && i.content.mix !== undefined)) return group.items
  const index = membersOf(group.id, masks).indexOf(mask)
  return group.items.map((i) => {
    if (i.content.kind !== 'effect' || i.content.mix === undefined) return i
    const { mix, ...content } = i.content
    return { ...i, content: { ...content, ...mixAt(mix, index) } }
  })
}

/** Copies what a mask shows, so that it can go its own way. */
export const ownCopy = <M extends Member>(mask: M, doc: Grouped<M>): Item[] =>
  shownItems(mask, doc).map((i) => ({ ...i, id: crypto.randomUUID() }))

/** Makes these masks, and no others, the members of a group. Masks that leave it, or another group, go on showing what they showed. */
export function inGroup<M extends Member, D extends Grouped<M>>(doc: D, id: string, members: string[]): D {
  const target = doc.groups.find((g) => g.id === id)
  const masks = doc.masks.map((m) => {
    const joins = members.includes(m.id)
    if (joins === (m.group === id)) return m
    const keeps = shownGroup(m, doc.groups) && !(joins && target?.items.length)
    return { ...m, group: joins ? id : null, items: keeps ? ownCopy(m, doc) : m.items }
  })
  return { ...doc, masks }
}

/** Ends the groups that have fewer than two masks left. */
export function tidyGroups<M extends Member, D extends Grouped<M>>(doc: D): D {
  const groups = doc.groups.filter((g) => membersOf(g.id, doc.masks).length > 1)
  const isLost = (m: M): boolean => m.group !== null && !groups.some((g) => g.id === m.group)
  if (groups.length === doc.groups.length && !doc.masks.some(isLost)) return doc
  const masks = doc.masks.map((m) =>
    isLost(m) ? { ...m, group: null, items: shownGroup(m, doc.groups) ? ownCopy(m, doc) : m.items } : m
  )
  return { ...doc, masks, groups }
}
