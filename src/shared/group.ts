import { mixAt } from './content'
import type { Item } from './content'
import { reactionAlone } from './react'
import type { Reacting, Reaction } from './react'

/** Masks that show the same content, unless they have some of their own. */
export interface Group {
  id: string
  name: string
  items: Item[]
  /** One picture across all its masks, instead of one in each. */
  whole: boolean
  /** How its masks follow the music. */
  reaction: Reaction
}

/** The part of a mask that says what it shows, and how. */
export interface Member extends Reacting {
  /** Its own content. */
  items: Item[]
}

interface Grouped<M extends Member> {
  /** From the back to the front. */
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

/** What a mask takes with it when it leaves its group: it goes on showing and reacting much as it did. */
function onItsOwn<M extends Member>(mask: M, doc: Grouped<M>, keeps = shownGroup(mask, doc.groups) !== null): M {
  const group = doc.groups.find((g) => g.id === mask.group)
  return {
    ...mask, group: null, exception: null, items: keeps ? ownCopy(mask, doc) : mask.items,
    reaction: group ? reactionAlone(mask, group.reaction) : mask.reaction
  }
}

/** Makes these masks, and no others, the members of a group. Masks that leave it, or another group, go on showing what they showed. */
export function inGroup<M extends Member, D extends Grouped<M>>(doc: D, id: string, members: string[]): D {
  const target = doc.groups.find((g) => g.id === id)
  const masks = doc.masks.map((m) => {
    const joins = members.includes(m.id)
    if (joins === (m.group === id)) return m
    const keeps = shownGroup(m, doc.groups) !== null && !(joins && target?.items.length)
    return { ...onItsOwn(m, doc, keeps), group: joins ? id : null }
  })
  return { ...doc, masks }
}

/** The rows of the list of masks, from the front to the back: single masks, and groups with their masks together. */
export function blocksOf<M extends Member>(masks: M[]): M[][] {
  const blocks = new Map<string, M[]>()
  for (const m of masks.toReversed()) {
    const block = blocks.get(m.group ?? m.id)
    if (block) block.push(m)
    else blocks.set(m.group ?? m.id, [m])
  }
  return [...blocks.values()]
}

/** The masks as they are drawn: from the back to the front. */
function drawnOrder<M extends Member>(blocks: M[][], masks: M[]): M[] {
  const order = blocks.flat().reverse()
  return order.every((m, i) => m === masks[i]) ? masks : order
}

/** Moves a mask or a whole group to a place among its neighbours, counted from the front. A mask in a group stays in it. */
export function restack<M extends Member>(masks: M[], ids: string[], place: number): M[] {
  const put = <T>(list: T[], one: T): T[] => {
    const rest = list.filter((o) => o !== one)
    return rest.toSpliced(Math.min(Math.max(place, 0), rest.length), 0, one)
  }
  const blocks = blocksOf(masks)
  const block = blocks.find((b) => b.some((m) => m.id === ids[0]))
  if (!block) return masks
  const inside = block.length > ids.length
  return drawnOrder(inside ? blocks.map((b) => (b === block ? put(b, b.find((m) => m.id === ids[0])!) : b)) : put(blocks, block), masks)
}

/** Ends the groups that have fewer than two masks left, and keeps the masks of the others together. */
export function tidyGroups<M extends Member, D extends Grouped<M>>(doc: D): D {
  const groups = doc.groups.filter((g) => membersOf(g.id, doc.masks).length > 1)
  const isLost = (m: M): boolean => m.group !== null && !groups.some((g) => g.id === m.group)
  const isWhole = groups.length === doc.groups.length && !doc.masks.some(isLost)
  const kept = isWhole
    ? doc.masks
    : doc.masks.map((m) => (isLost(m) ? onItsOwn(m, doc) : m))
  const masks = drawnOrder(blocksOf(kept), kept)
  return isWhole && masks === doc.masks ? doc : { ...doc, masks, groups }
}
