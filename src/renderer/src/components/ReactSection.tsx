import { BANDS } from '../../../shared/bands'
import { membersOf } from '../../../shared/group'
import type { Group } from '../../../shared/group'
import { DIRECTIONS } from '../../../shared/react'
import type { Direction, Part, Reaction } from '../../../shared/react'
import type { Mask } from '../lib/project'
import { chooseMasks, equalizerOf, goTo, hasSeveral, isGroup, openGrid, setException, setReaction, splitShapes, useStore } from '../store'
import type { Owner } from '../store'
import { t } from '../strings'
import { Choice } from './Choice'
import { Icon } from './Icon'
import { openMusic } from './MusicPanel'
import { Slider } from './Slider'

type Mode = Reaction['mode']

/** How the music lights a mask or the masks of a group, whatever they show. */
export function ReactSection({ owner }: { owner: Owner }): React.JSX.Element {
  const { doc } = useStore()
  const group = isGroup(owner) ? owner : null
  const mask = isGroup(owner) ? null : owner
  const above = mask && doc.groups.find((g) => g.id === mask.group)
  if (mask && above && above.reaction.mode !== 'off') return <Apart mask={mask} group={above} />
  const { reaction } = owner
  // Off would not be true while some of its masks react by themselves.
  const some = group && reaction.mode === 'off' && membersOf(group.id, doc.masks).some((m) => m.reaction.mode !== 'off')
  return (
    <section className="group">
      <Choice<Mode>
        label={t.react.title}
        options={['off', 'together', 'equalizer']}
        names={t.react.modes}
        value={some ? null : reaction.mode}
        disabled={group ? [] : ['equalizer']}
        onChange={(mode) => setReaction(owner, null, { mode })}
      />
      {some && <p className="muted">{t.react.some}</p>}
      {mask && !above && <Several mask={mask} />}
      {reaction.mode === 'together' && (
        <Choice<Part>
          label={t.react.part}
          options={['all', 'bass', 'mid', 'treble']}
          names={{ all: t.react.all, ...t.music.ranges }}
          value={reaction.part}
          onChange={(part) => setReaction(owner, null, { part })}
        />
      )}
      {group && reaction.mode === 'equalizer' && <Equalizer group={group} />}
      {reaction.mode !== 'off' && (
        <>
          <Slider label={t.react.rest} value={reaction.rest} min={0} max={100} unit="%" onChange={(rest) => setReaction(owner, 'rest', { rest })} />
          <Hearing />
        </>
      )}
    </section>
  )
}

/** An equalizer takes several masks. Says how to get them. */
function Several({ mask }: { mask: Mask }): React.JSX.Element {
  const count = useStore((s) => s.doc.masks.length)
  if (hasSeveral(mask))
    return (
      <>
        <p className="muted">{t.react.oneMask(mask.shapes.length)}</p>
        <button className="wide" onClick={() => splitShapes(mask.id)}>
          <Icon name="group" />
          {t.react.splitShapes(mask.shapes.length)}
        </button>
      </>
    )
  const cut = (
    <button className="wide" onClick={() => openGrid(mask.id)}>
      <Icon name="cells" />
      {t.grid.cut}
    </button>
  )
  if (count < 2)
    return (
      <>
        <p className="muted">{t.react.needsSplit}</p>
        {cut}
      </>
    )
  return (
    <>
      <p className="muted">{t.react.needsGroup}</p>
      {cut}
      <button
        className="wide"
        onClick={() => {
          goTo('mask')
          chooseMasks(null)
        }}
      >
        <Icon name="group" />
        {t.group.make}
      </button>
    </>
  )
}

function Equalizer({ group }: { group: Group }): React.JSX.Element {
  const state = useStore()
  const { direction, bands, grid } = equalizerOf(group, state)
  const sides = direction === 'right' || direction === 'left' || (direction === 'each' && grid.columns === 1) ? t.react.ends : t.react.sides
  return (
    <>
      <Choice<Direction>
        label={t.react.direction}
        options={DIRECTIONS}
        names={t.react.directions}
        value={direction}
        columns={3}
        onChange={(d) => setReaction(group, null, { direction: d })}
      />
      <p className="muted">{t.react.explained[direction]}</p>
      {direction !== 'center' && (
        <>
          <Slider label={t.react.bands} value={bands} min={1} max={BANDS} unit="" onChange={(n) => setReaction(group, 'bands', { bands: n })} />
          <Choice<'plain' | 'flipped'>
            label={t.react.bass}
            options={['plain', 'flipped']}
            names={sides}
            value={group.reaction.flipped ? 'flipped' : 'plain'}
            onChange={(v) => setReaction(group, null, { flipped: v === 'flipped' })}
          />
        </>
      )}
    </>
  )
}

/** For a mask whose group reacts: along with it, by itself, or not at all. */
function Apart({ mask, group }: { mask: Mask; group: Group }): React.JSX.Element {
  const { exception } = mask
  const own = typeof exception === 'number'
  return (
    <section className="group">
      <Choice<'group' | 'own' | 'off'>
        label={t.react.title}
        options={['group', 'own', 'off']}
        names={t.react.exceptions}
        value={exception === null ? 'group' : own ? 'own' : 'off'}
        onChange={(v) => setException(mask, null, v === 'group' ? null : v === 'off' ? 'off' : own ? exception : 0.5 / BANDS)}
      />
      {own && (
        <>
          <Slider
            label={t.react.band}
            value={Math.min(Math.floor(exception * BANDS), BANDS - 1) + 1}
            min={1}
            max={BANDS}
            unit=""
            onChange={(n) => setException(mask, 'band', (n - 0.5) / BANDS)}
          />
          <p className="muted">{t.react.bandHint}</p>
        </>
      )}
      <p className="muted">{t.react.likeGroup(group.name, t.react.modes[group.reaction.mode])}</p>
      {exception !== 'off' && <Hearing />}
    </section>
  )
}

/** Says when there is no music to react to, and where to do something about it. */
function Hearing(): React.JSX.Element | null {
  const { state, hears } = useStore((s) => s.sound)
  if (state === 'starting' || (state === 'on' && hears !== 'nothing')) return null
  return (
    <>
      <p className="warning" role="alert">
        {state === 'on' ? t.react.silent : t.react.deaf}
      </p>
      <button className="wide" onClick={openMusic}>
        <Icon name="music" />
        {t.react.openMusic}
      </button>
    </>
  )
}
