/** Undo history over immutable values. */
export interface History<T> {
  past: T[]
  future: T[]
}

export const emptyHistory = <T>(): History<T> => ({ past: [], future: [] })

export function record<T>(h: History<T>, before: T, limit = 60): History<T> {
  return { past: [...h.past, before].slice(-limit), future: [] }
}

export function undo<T>(h: History<T>, current: T): [History<T>, T] {
  const previous = h.past.at(-1)
  if (previous === undefined) return [h, current]
  return [{ past: h.past.slice(0, -1), future: [current, ...h.future] }, previous]
}

export function redo<T>(h: History<T>, current: T): [History<T>, T] {
  if (!h.future.length) return [h, current]
  const [next, ...future] = h.future
  return [{ past: [...h.past, current], future }, next]
}
