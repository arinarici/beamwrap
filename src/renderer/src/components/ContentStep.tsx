import { useEffect, useState } from 'react'
import { FONTS, isSurfaceEffect, reliefOf, rowsOf, turnOf, usesRelief } from '../../../shared/content'
import type { Content, Fit, Item, Scroll } from '../../../shared/content'
import { CENTRED, MAX_ZOOM, MIN_ZOOM } from '../../../shared/place'
import type { Mask } from '../lib/project'
import { EFFECT_COLOR } from '../lib/effects'
import { videoInfo } from '../lib/media'
import { chooseImage, chooseVideo } from '../lib/pick'
import { addItem, mergeParts, patchItem, pickMask, placePicture, playAll, set, splitMask, turnItem, useStore } from '../store'
import { t } from '../strings'
import { EffectTiles, newEffect } from './EffectTiles'
import { Icon } from './Icon'
import { Popover } from './Popover'
import { ReliefView } from './ReliefView'
import { NoMaskYet, ProjectorPreview } from './ProjectorPreview'
import { Slider } from './Slider'
import { Timeline } from './Timeline'

export function ContentStep(): React.JSX.Element {
  const { doc, activeMaskId, itemId, mode } = useStore()
  const mask = doc.masks.find((m) => m.id === activeMaskId) ?? doc.masks[0]
  if (!mask) return <NoMaskYet text={t.content.noMask} />
  const several = doc.masks.some((m) => rowsOf(m.items).some((r) => r.length > 1))
  const split = (label: string, icon: 'columns2' | 'rows2' | 'columns3' | 'split', columns: number, rows: number) => ({
    label, icon, onPick: () => splitMask(mask.id, columns, rows)
  })
  return (
    <main className="workspace">
      <section className="stage-column">
        <div className="stage-title">
          <h2>{t.content.shows(mask.name)}</h2>
          <Popover
            label={t.content.splitHint}
            className="title-button"
            options={[
              ...(mask.part
                ? [{ label: t.content.mergeParts(mask.part.name), icon: 'merge' as const, onPick: () => mergeParts(mask.id) }]
                : []),
              split(t.content.splits.columns2, 'columns2', 2, 1),
              split(t.content.splits.rows2, 'rows2', 1, 2),
              split(t.content.splits.columns3, 'columns3', 3, 1),
              split(t.content.splits.grid, 'split', 2, 2)
            ]}
          >
            <Icon name="split" />
            {t.content.split}
          </Popover>
          {several && (
            <button className="title-button play" aria-pressed={!itemId && mode === 'show'} onClick={playAll}>
              <Icon name="play" />
              {t.content.play}
            </button>
          )}
        </div>
        <ProjectorPreview />
        <Timeline mask={mask} />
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
      <div className="panel-scroll" key={item?.id ?? (adding === null ? mask.id : 'adding')}>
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
          <section className="group">
            <ContentEditor item={item} maskId={mask.id} />
          </section>
        ) : adding !== null || !mask.items.length ? (
          <Gallery adding={mask.items.length ? adding : null} />
        ) : (
          <section className="group">
            <p className="muted">{t.content.pickHint}</p>
          </section>
        )}
      </div>
    </aside>
  )
}

function Gallery({ adding }: { adding: number | 'top' | null }): React.JSX.Element {
  return (
    <section className="group">
      <h2>{adding === null ? t.content.choose : adding === 'top' ? t.content.chooseTop : t.content.chooseNext}</h2>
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
      {adding !== null && (
        <button className="wide quiet" onClick={() => set({ adding: null })}>
          {t.content.cancel}
        </button>
      )}
    </section>
  )
}

function ContentEditor({ item, maskId }: { item: Item; maskId: string }): React.JSX.Element {
  const c = item.content
  const edit = (key: string | null, patch: Partial<Content>): void =>
    patchItem(item.id, key, { content: { ...c, ...patch } as Content })
  const slider = (key: 'speed' | 'intensity' | 'size' | 'relief', value: number, label = t.content[key]): React.JSX.Element => (
    <Slider label={label} value={value} min={0} max={100} unit="" onChange={(v) => edit(key, { [key]: v })} />
  )
  const turn = turnOf(c)
  const turning = (
    <>
      <Slider label={t.content.turn} value={turn} min={-180} max={180} step={0.5} unit="°" onChange={(v) => turnItem(item.id, 'turn', v)} />
      {turn !== 0 && (
        <button className="wide" onClick={() => turnItem(item.id, null, 0)}>
          {t.content.straighten}
        </button>
      )}
    </>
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
        {slider('relief', reliefOf(c), isSurfaceEffect(c.effect) ? t.content.relief : t.content.follow)}
        {usesRelief(c) && <ReliefView maskId={maskId} />}
        <h2>{t.content.otherEffect}</h2>
        <EffectTiles
          current={c.effect}
          onPick={(effect) =>
            edit(null, {
              effect,
              color: c.color === EFFECT_COLOR[c.effect] ? EFFECT_COLOR[effect] : c.color,
              // The slider means something else on the other kind of effect.
              relief: isSurfaceEffect(effect) === isSurfaceEffect(c.effect) ? c.relief : undefined
            })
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
        {turning}
        <p className="muted">{t.content.turnHint}</p>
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
        onChange={(fit) => edit(null, { fit, place: turn ? { ...CENTRED, turn } : undefined })}
      />
      <Slider
        label={t.content.size}
        value={Math.round((c.place ?? CENTRED).zoom * 100)}
        min={MIN_ZOOM * 100}
        max={MAX_ZOOM * 100}
        unit="%"
        onChange={(v) => placePicture(item.id, 'zoom', { ...(c.place ?? CENTRED), zoom: v / 100 })}
      />
      {turning}
      <p className="muted">{t.content.placeHint}</p>
      {c.place && (c.place.x !== 0 || c.place.y !== 0) && (
        <button className="wide" onClick={() => placePicture(item.id, null, { ...c.place!, x: 0, y: 0 })}>
          {t.content.recentre}
        </button>
      )}
    </>
  )
}

/** Projects remember where a video is, not the video itself. Says so when it has moved. */
function VideoCheck({ path }: { path: string }): React.JSX.Element | null {
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let current = true
    setMissing(false)
    videoInfo(path).catch(() => current && setMissing(true))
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
