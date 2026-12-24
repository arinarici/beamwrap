/** Follows the pointer until it is let go, even when the thing under it is drawn anew. */
export function follow(move: (e: PointerEvent) => void, end: () => void): void {
  const stop = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
    end()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
}
