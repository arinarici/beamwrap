import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import type { IconName } from './Icon'

export interface Option {
  label: string
  icon: IconName
  pressed?: boolean
  onPick: () => void
}

/** A button that opens a short list of choices. */
export function Popover({ label, className, options, children }: {
  label: string
  className?: string
  options: Option[]
  children: React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState<React.CSSProperties | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    list.current?.querySelector('button')?.focus()
    const close = (): void => setOpen(null)
    const onPointerDown = (e: PointerEvent): void => {
      const inside = [list.current, button.current].some((el) => el?.contains(e.target as Node))
      if (!inside) close()
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  const onKeyDown = (e: React.KeyboardEvent): void => {
    // The app's own shortcuts, such as Space for Show mode, wait while the list is open.
    e.stopPropagation()
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!by) return
    e.preventDefault()
    const buttons = [...list.current!.querySelectorAll('button')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(at + by + buttons.length) % buttons.length].focus()
  }

  const toggle = (): void => {
    const r = button.current!.getBoundingClientRect()
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 220))
    const below = r.bottom + 8 + options.length * 46 < window.innerHeight
    setOpen(open ? null : below ? { left, top: r.bottom + 6 } : { left, bottom: window.innerHeight - r.top + 6 })
  }

  return (
    <>
      <button ref={button} className={className} aria-haspopup="menu" aria-expanded={!!open} aria-label={label} title={label} onClick={toggle}>
        {children}
      </button>
      {open &&
        createPortal(
          <div ref={list} className="popover" role="menu" style={open} onKeyDown={onKeyDown} onKeyUp={(e) => e.stopPropagation()}>
            {options.map((o) => (
              <button
                key={o.label}
                role="menuitemradio"
                aria-checked={!!o.pressed}
                onClick={() => {
                  setOpen(null)
                  o.onPick()
                }}
              >
                <Icon name={o.icon} />
                {o.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  )
}
