import { useStore } from '../store'
import type { Doc } from './project'
import { serialize } from './project'

const PAUSE = 1000

/**
 * Keeps the project on disk without being asked: shortly after every change,
 * and before the app quits. Until something changes, the file is left alone.
 */
export function connectAutosave(): () => void {
  let written: Doc = useStore.getState().doc
  let pending = false
  let timer = 0
  let quitting = false
  let queue = Promise.resolve()

  const tell = (now: boolean): void => {
    if (now !== pending) window.api.unwritten(now)
    pending = now
  }
  // One at a time, so that an older state never lands on top of a newer one.
  const write = (): void => {
    clearTimeout(timer)
    queue = queue
      .then(async () => {
        const { doc } = useStore.getState()
        if (doc !== written) await window.api.autosave(await serialize(doc))
        written = doc
      })
      .catch((e) => console.warn('Autosave could not be written', e))
      .then(() => {
        if (useStore.getState().doc === written || quitting) tell(false)
      })
  }
  const off = [
    useStore.subscribe((now, before) => {
      if (now.doc === before.doc) return
      tell(true)
      clearTimeout(timer)
      timer = window.setTimeout(write, PAUSE)
    }),
    window.api.onQuit(() => {
      quitting = true
      write()
    })
  ]
  return () => {
    clearTimeout(timer)
    off.forEach((fn) => fn())
  }
}
