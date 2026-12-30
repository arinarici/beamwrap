import { Fragment, useEffect, useRef, useState } from 'react'
import { blocksOf } from '../../../shared/group'
import type { Group } from '../../../shared/group'
import { reacts } from '../../../shared/react'
import type { Mask } from '../lib/project'
import { endDrag, moveMasks, set, toggleChoice, toggleGroup, useStore } from '../store'
import { t } from '../strings'
import { follow } from './follow'
import { Icon } from './Icon'

/**
 * The masks from the front to the back, with those of a group folded together. Rows are dragged to change
 * that order. Pointing at one shows in the picture which masks it means.
 */
export function MaskList({ look, onPick, onPickGroup, choosing, children }: {
  /** Class of a row: active, along, or nothing. */
  look: (masks: Mask[], group: Group | null) => string
  onPick: (mask: Mask) => void
  onPickGroup: (group: Group) => void
  /** Ids that are ticked, while masks are chosen for a group. */
  choosing?: string[]
  /** Buttons at the end of a row. */
  children?: (masks: Mask[], group: Group | null) => React.ReactNode
}): React.JSX.Element {
  const { doc, openGroups } = useStore()
  const list = useRef<HTMLUListElement>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const wasDragged = useRef(false)
  useEffect(() => () => set({ pointed: [] }), [])
  const blocks = blocksOf(doc.masks)
  const canMove = !choosing && doc.masks.length > 1

  const startMove = (e: React.PointerEvent, masks: Mask[], id: string, inside: boolean): void => {
    wasDragged.current = false
    if (e.button !== 0 || !canMove) return
    const { clientY } = e
    follow(
      (m) => {
        if (!wasDragged.current) {
          if (Math.abs(m.clientY - clientY) < 6) return
          wasDragged.current = true
          setDragged(id)
          endDrag()
        }
        // An open group is as tall as all its rows.
        const spans = new Map<string, { top: number; bottom: number }>()
        for (const li of list.current?.querySelectorAll<HTMLElement>(inside ? `[data-block="${masks[0].group}"][data-mask]` : 'li') ?? []) {
          const key = (inside ? li.dataset.mask : li.dataset.block)!
          const { top, bottom } = li.getBoundingClientRect()
          spans.set(key, { top: spans.get(key)?.top ?? top, bottom })
        }
        const above = [...spans].filter(([key, s]) => key !== id && (s.top + s.bottom) / 2 < m.clientY)
        moveMasks(masks.map((o) => o.id), above.length)
      },
      () => {
        if (wasDragged.current) endDrag()
        setDragged(null)
      }
    )
  }

  const step = (e: React.KeyboardEvent, masks: Mask[], inside: boolean): void => {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!e.altKey || !by || !canMove) return
    e.preventDefault()
    e.stopPropagation()
    const block = blocks.findIndex((b) => b.includes(masks[0]))
    moveMasks(masks.map((m) => m.id), (inside ? blocks[block].indexOf(masks[0]) : block) + by)
    endDrag()
  }

  const row = (masks: Mask[], group: Group | null, inside = false): React.JSX.Element => {
    const ticked = choosing && masks.filter((m) => choosing.includes(m.id)).length
    const isOpen = !!group && openGroups.includes(group.id)
    const { id, name } = group ?? masks[0]
    const follows = group ? group.reaction.mode !== 'off' : reacts(masks[0], doc.groups)
    return (
      <li
        key={id}
        data-block={masks[0].group ?? id}
        data-mask={inside ? id : undefined}
        className={[
          choosing ? '' : look(masks, group), inside ? 'inside' : '', masks.some((m) => m.visible) ? '' : 'unseen', id === dragged ? 'dragged' : ''
        ].join(' ').trim()}
        onPointerEnter={() => set({ pointed: masks.map((m) => m.id) })}
        onPointerLeave={() => set({ pointed: [] })}
      >
        {group && (
          <button
            className="icon-button fold"
            aria-expanded={isOpen}
            aria-label={isOpen ? t.group.close(name) : t.group.open(name)}
            onClick={() => toggleGroup(group.id)}
          >
            <Icon name="fold" />
          </button>
        )}
        <button
          className="mask-name"
          {...(ticked === undefined
            ? { 'aria-pressed': look(masks, group) !== '' }
            : { role: 'checkbox', 'aria-checked': ticked === masks.length || (ticked > 0 && 'mixed') })}
          onPointerDown={(e) => startMove(e, masks, id, inside)}
          onKeyDown={(e) => step(e, masks, inside)}
          onClick={(e) => {
            // Letting go after a drag is no click. Those from the keyboard have no `detail`.
            if (e.detail && wasDragged.current) return
            if (choosing) toggleChoice(masks.map((m) => m.id))
            else if (group) onPickGroup(group)
            else onPick(masks[0])
          }}
        >
          {ticked !== undefined ? <i className="tick" /> : !group && <i style={{ background: masks[0].color }} />}
          <span>{name}</span>
          {group && <small>{masks.length}</small>}
          {follows && (
            <em role="img" aria-label={t.react.reacts} title={t.react.reacts}>
              <Icon name="music" />
            </em>
          )}
        </button>
        {!choosing && children?.(masks, group)}
      </li>
    )
  }

  return (
    <ul className={`mask-list${canMove ? ' movable' : ''}`} ref={list}>
      {blocks.map((masks) => {
        const group = doc.groups.find((g) => g.id === masks[0].group)
        if (!group) return row(masks, null)
        return (
          <Fragment key={group.id}>
            {row(masks, group)}
            {openGroups.includes(group.id) && masks.map((m) => row([m], null, true))}
          </Fragment>
        )
      })}
    </ul>
  )
}
