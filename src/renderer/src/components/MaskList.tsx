import { Fragment, useEffect } from 'react'
import { membersOf } from '../../../shared/group'
import type { Group } from '../../../shared/group'
import type { Mask } from '../lib/project'
import { set, toggleChoice, toggleGroup, useStore } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'

/** The masks, with those of a group folded together. Pointing at a row shows in the picture which ones it means. */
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
  useEffect(() => () => set({ pointed: [] }), [])

  const row = (masks: Mask[], group: Group | null, inside = false): React.JSX.Element => {
    const ticked = choosing && masks.filter((m) => choosing.includes(m.id)).length
    const isOpen = !!group && openGroups.includes(group.id)
    const name = (group ?? masks[0]).name
    return (
      <li
        key={(group ?? masks[0]).id}
        className={[choosing ? '' : look(masks, group), inside ? 'inside' : '', masks.some((m) => m.visible) ? '' : 'unseen'].join(' ').trim()}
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
          onClick={() => (choosing ? toggleChoice(masks.map((m) => m.id)) : group ? onPickGroup(group) : onPick(masks[0]))}
        >
          {ticked !== undefined ? <i className="tick" /> : !group && <i style={{ background: masks[0].color }} />}
          <span>{name}</span>
          {group && <small>{masks.length}</small>}
        </button>
        {!choosing && children?.(masks, group)}
      </li>
    )
  }

  const listed = new Set<string>()
  return (
    <ul className="mask-list">
      {doc.masks.map((m) => {
        const group = doc.groups.find((g) => g.id === m.group)
        if (!group) return row([m], null)
        if (listed.has(group.id)) return null
        listed.add(group.id)
        const members = membersOf(group.id, doc.masks)
        return (
          <Fragment key={group.id}>
            {row(members, group)}
            {openGroups.includes(group.id) && members.map((o) => row([o], null, true))}
          </Fragment>
        )
      })}
    </ul>
  )
}
