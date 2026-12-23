import type { Surface } from './surface'

/** The part of a mask that says how it is aligned. */
export interface Aligned {
  id: string
  /** Its own alignment, or null to use another. */
  own: Surface | null
  /** The mask whose own alignment this one uses, or null for the shared one. */
  follows: string | null
}

/** The mask whose alignment moves this one: itself or the one it follows. Null means the shared alignment. */
export function leaderOf<M extends Aligned>(mask: M, masks: M[]): M | null {
  if (mask.own) return mask
  return (mask.follows && masks.find((m) => m.id === mask.follows && m.own)) || null
}

export function surfaceOf<M extends Aligned>(mask: M, scene: { masks: M[]; shared: Surface | null }): Surface | null {
  return leaderOf(mask, scene.masks)?.own ?? scene.shared
}

/**
 * Keeps masks together through a change. When the mask they followed is gone,
 * the first of them takes over its alignment and the others follow that one.
 * When it follows something else now, they go along.
 */
export function relink<M extends Aligned>(before: M[], after: M[]): M[] {
  const heirs = new Map<string, string>()
  return after.map((m) => {
    if (!m.follows) return m
    if (m.own) return { ...m, follows: null }
    const leader = after.find((l) => l.id === m.follows)
    if (leader) return leader.own ? m : { ...m, follows: leader.follows }
    const heir = heirs.get(m.follows)
    const own = before.find((b) => b.id === m.follows)?.own
    if (heir || !own) return { ...m, follows: heir ?? null }
    heirs.set(m.follows, m.id)
    return { ...m, own, follows: null }
  })
}
