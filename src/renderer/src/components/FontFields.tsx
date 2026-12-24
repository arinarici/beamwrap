import { useEffect, useRef, useState } from 'react'
import { familiesOf, styleLike } from '../../../shared/fonts'
import type { Family, FontData } from '../../../shared/fonts'
import { t } from '../strings'
import { Icon } from './Icon'

/** What the app last found, so that the list is there at once the next time. */
let known: Family[] = []

/** The fonts installed on this Mac. */
function useFamilies(): Family[] {
  const [families, setFamilies] = useState(known)
  useEffect(() => {
    let current = true
    const { queryLocalFonts } = window as unknown as { queryLocalFonts: () => Promise<FontData[]> }
    queryLocalFonts().then(
      (fonts) => {
        known = familiesOf(fonts)
        if (current) setFamilies(known)
      },
      (e) => console.warn('The fonts could not be listed', e)
    )
    return () => {
      current = false
    }
  }, [])
  return families
}

/** Chooses among all fonts on this Mac, each shown with the text itself, and one of the font's styles. */
export function FontFields({ family, face, text, onChange }: {
  family: string
  face: string | undefined
  text: string
  onChange: (font: string, face: string) => void
}): React.JSX.Element {
  const families = useFamilies()
  const [isOpen, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const current = families.find((f) => f.name === family)
  const style = current && (current.styles.find((s) => s.face === face) ?? styleLike(current, 'Bold'))
  const words = search.toLowerCase().split(/\s+/)
  const found = families.filter((f) => words.every((w) => f.name.toLowerCase().includes(w)))
  const sample = text.trim().split('\n')[0].slice(0, 30) || t.content.sample

  // Opens at the font in use, and keeps it in view while the list changes or the arrow keys go through it.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, family, search])

  const pick = (f: Family): void => onChange(f.name, styleLike(f, style?.name ?? 'Bold').face)
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape' || e.key === 'Enter') setOpen(false)
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!by || !found.length) return
    e.preventDefault()
    const at = found.findIndex((f) => f.name === family)
    pick(found[at < 0 ? 0 : (at + by + found.length) % found.length])
  }

  return (
    <>
      <div className="field">
        <span>{t.content.font}</span>
        <button
          className="font-button"
          aria-label={`${t.content.font}: ${family}`}
          aria-expanded={isOpen}
          style={{ fontFamily: `"${family}"` }}
          onClick={() => {
            setSearch('')
            setOpen(!isOpen)
          }}
        >
          <span>{family}</span>
          <Icon name="fold" />
        </button>
        {isOpen && (
          <div className="fonts">
            <input
              type="search"
              autoFocus
              placeholder={t.content.findFont}
              aria-label={t.content.findFont}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <div ref={list} role="listbox" aria-label={t.content.font}>
              {found.map((f) => (
                <button
                  key={f.name}
                  role="option"
                  aria-label={f.name}
                  aria-selected={f.name === family}
                  tabIndex={-1}
                  // The arrow keys keep working after a click.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => pick(f)}
                >
                  <span style={{ fontFamily: `"${f.name}"` }}>{sample}</span>
                  <small>{f.name}</small>
                </button>
              ))}
              {!found.length && <p className="muted">{t.content.noFont}</p>}
            </div>
          </div>
        )}
      </div>
      {current && style && current.styles.length > 1 && (
        <label className="field">
          <span>{t.content.style}</span>
          <select value={style.face} onChange={(e) => onChange(family, e.target.value)}>
            {current.styles.map((s) => (
              <option key={s.face} value={s.face}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  )
}
