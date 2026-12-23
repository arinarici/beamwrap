import { useEffect, useState } from 'react'
import { FONTS, MAX_DURATION, MIN_DURATION } from '../../../shared/content'
import type { Content, Fit, Item, Scroll, Transition } from '../../../shared/content'
import type { Mask } from '../lib/project'
import { EFFECT_COLOR } from '../lib/effects'
import { chooseImage, chooseVideo, videoLength } from '../lib/pick'
import { addItem, moveItem, patchItem, pickMask, playAll, removeItem, set, useStore } from '../store'
import { t } from '../strings'
import { EffectTiles, newEffect } from './EffectTiles'
import { Icon } from './Icon'
import { NoMaskYet, ProjectorPreview } from './ProjectorPreview'
import { Slider } from './Slider'
import { Timeline } from './Timeline'

export function ContentStep(): React.JSX.Element {
  const { doc, activeMaskId, itemId, mode } = useStore()
  const mask = doc.masks.find((m) => m.id === activeMaskId) ?? doc.masks[0]
  if (!mask) return <NoMaskYet text={t.content.noMask} />
  const several = doc.masks.some((m) => m.items.length > 1)
  return (
    <main className="workspace">
      <section className="stage-column">
        <div className="stage-title">
          <h2>{t.content.shows(mask.name)}</h2>
          {several && (
            <button className="play" aria-pressed={!itemId && mode === 'show'} onClick={playAll}>
              <Icon name="play" />
              {t.content.play}
            </button>
          )}
        </div>
        <ProjectorPreview />
        <Timeline items={mask.items} />
      </section>
      <ContentPanel mask={mask} />
    </main>
  )
}

function ContentPanel({ mask }: { mask: Mask }): React.JSX.Element {
  const { doc, itemId, adding } = useStore()
  const item = mask.items.find((i) => i.id === itemId)
  return (
    <aside className="panel">
      <div className="panel-scroll" key={item?.id ?? (adding ? 'adding' : mask.id)}>
        {doc.masks.length > 1 && (
          <section className="group">
            <ul className="mask-list">
              {doc.masks.map((m) => (
                <li key={m.id} className={m === mask ? 'active' : ''}>
                  <button className="mask-name" aria-pressed={m === mask} onClick={() => pickMask(m.id)}>
                    <i style={{ background: m.color }} />
                    {m.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {item ? (
          <ItemEditor item={item} mask={mask} />
        ) : adding || !mask.items.length ? (
          <Gallery cancel={adding && mask.items.length > 0} />
        ) : (
          <section className="group">
            <p className="muted">{t.content.pickHint}</p>
          </section>
        )}
      </div>
    </aside>
  )
}

function Gallery({ cancel }: { cancel: boolean }): React.JSX.Element {
  return (
    <section className="group">
      <h2>{t.content.choose}</h2>
      <div className="kinds">
        <button onClick={() => void chooseImage()}>
          <Icon name="photo" />
          {t.content.image}
        </button>
        <button onClick={() => void chooseVideo()}>
          <Icon name="video" />
          {t.content.video}
        </button>
        <button
          onClick={() =>
            addItem({ kind: 'text', text: t.content.sample, font: FONTS[0], color: '#ffffff', size: 35, scroll: 'off', speed: 50 })
          }
        >
          <Icon name="text" />
          {t.content.text}
        </button>
        <button onClick={() => addItem({ kind: 'color', color: '#ffffff' })}>
          <Icon name="drop" />
          {t.content.color}
        </button>
      </div>
      <h2>{t.content.effects}</h2>
      <EffectTiles onPick={(e) => addItem(newEffect(e))} />
      {cancel && (
        <button className="wide quiet" onClick={() => set({ adding: false })}>
          {t.content.cancel}
        </button>
      )}
    </section>
  )
}

const TRANSITIONS: Transition[] = ['cut', 'fade', 'wipe']

function ItemEditor({ item, mask }: { item: Item; mask: Mask }): React.JSX.Element {
  const index = mask.items.indexOf(item)
  const last = mask.items.length - 1
  return (
    <>
      <section className="group">
        <ContentEditor item={item} />
      </section>
      <section className="group">
        {last > 0 ? (
          <>
            <Slider
              label={t.content.duration}
              value={item.duration}
              min={MIN_DURATION}
              max={MAX_DURATION}
              unit="s"
              onChange={(duration) => patchItem(item.id, 'duration', { duration })}
            />
            <Choice
              label={t.content.transition}
              options={TRANSITIONS}
              names={t.content.transitions}
              value={item.transition}
              onChange={(transition) => patchItem(item.id, null, { transition })}
            />
            <div className="pair">
              <button disabled={index === 0} onClick={() => moveItem(item.id, index - 1)}>
                <Icon name="earlier" />
                {t.content.earlier}
              </button>
              <button disabled={index === last} onClick={() => moveItem(item.id, index + 1)}>
                {t.content.later}
                <Icon name="later" />
              </button>
            </div>
          </>
        ) : (
          <p className="muted">{t.content.sequenceHint}</p>
        )}
        <button className="wide quiet" onClick={() => removeItem(item.id)}>
          <Icon name="trash" />
          {t.content.remove}
        </button>
      </section>
    </>
  )
}

function ContentEditor({ item }: { item: Item }): React.JSX.Element {
  const c = item.content
  const edit = (key: string | null, patch: Partial<Content>): void =>
    patchItem(item.id, key, { content: { ...c, ...patch } as Content })
  const slider = (key: 'speed' | 'intensity' | 'size', value: number): React.JSX.Element => (
    <Slider label={t.content[key]} value={value} min={0} max={100} unit="" onChange={(v) => edit(key, { [key]: v })} />
  )
  if (c.kind === 'color') return <ColorField value={c.color} onChange={(color) => edit('color', { color })} />
  if (c.kind === 'effect')
    return (
      <>
        <h2>{t.effects[c.effect]}</h2>
        <ColorField value={c.color} onChange={(color) => edit('color', { color })} />
        {slider('speed', c.speed)}
        {slider('intensity', c.intensity)}
        {slider('size', c.size)}
        <h2>{t.content.otherEffect}</h2>
        <EffectTiles
          current={c.effect}
          onPick={(effect) =>
            edit(null, { effect, color: c.color === EFFECT_COLOR[c.effect] ? EFFECT_COLOR[effect] : c.color })
          }
        />
      </>
    )
  if (c.kind === 'text')
    return (
      <>
        <textarea
          aria-label={t.content.text}
          rows={3}
          maxLength={500}
          value={c.text}
          onChange={(e) => edit('text', { text: e.target.value })}
        />
        <label className="field">
          <span>{t.content.font}</span>
          <select value={c.font} onChange={(e) => edit(null, { font: e.target.value })}>
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <ColorField value={c.color} onChange={(color) => edit('color', { color })} />
        {slider('size', c.size)}
        <Choice<Scroll>
          label={t.content.scroll}
          options={['off', 'left', 'right']}
          names={t.content.scrolls}
          value={c.scroll}
          onChange={(scroll) => edit(null, { scroll })}
        />
        {c.scroll !== 'off' && slider('speed', c.speed)}
      </>
    )
  return (
    <>
      <h2 className="file-name">{c.name}</h2>
      {c.kind === 'video' && <VideoCheck path={c.path} />}
      <button className="wide" onClick={() => void (c.kind === 'image' ? chooseImage(item.id) : chooseVideo(item.id))}>
        {c.kind === 'image' ? t.content.replaceImage : t.content.replaceVideo}
      </button>
      <Choice<Fit>
        label={t.content.fit}
        options={['fill', 'fit']}
        names={t.content.fits}
        value={c.fit}
        onChange={(fit) => edit(null, { fit })}
      />
    </>
  )
}

/** Projects remember where a video is, not the video itself. Says so when it has moved. */
function VideoCheck({ path }: { path: string }): React.JSX.Element | null {
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let current = true
    setMissing(false)
    videoLength(path).catch(() => current && setMissing(true))
    return () => {
      current = false
    }
  }, [path])
  return missing ? (
    <p className="warning" role="alert">
      {t.content.videoMissing}
    </p>
  ) : null
}

function ColorField({ value, onChange }: { value: string; onChange: (color: string) => void }): React.JSX.Element {
  return (
    <label className="field color-field">
      <span>{t.content.color}</span>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function Choice<T extends string>({ label, options, names, value, onChange }: {
  label: string
  options: T[]
  names: Record<T, string>
  value: T
  onChange: (v: T) => void
}): React.JSX.Element {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o} aria-pressed={o === value} onClick={() => onChange(o)}>
            {names[o]}
          </button>
        ))}
      </div>
    </div>
  )
}
