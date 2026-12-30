import { useEffect, useState } from 'react'
import { COLORS, MAX_TILES, NEW_MIX, canTurn, isGame, isSurfaceEffect, reliefOf, rowsOf, runsOf, turnOf, usesRelief } from '../../../shared/content'
import type { Content, Fit, Item, Scroll, Side } from '../../../shared/content'
import { membersOf, shownGroup } from '../../../shared/group'
import type { Group } from '../../../shared/group'
import { reacts } from '../../../shared/react'
import { sourceOf } from '../../../shared/shader'
import type { ParamValue } from '../../../shared/shader'
import { CENTRED, MAX_ZOOM, MIN_ZOOM, allowedStep, placeOf, withSide } from '../../../shared/place'
import type { Mask } from '../lib/project'
import { EFFECT_COLOR } from '../lib/effects'
import { keepShader, paramLabel } from '../lib/shaders'
import { videoInfo } from '../lib/media'
import { chooseImage, chooseVideo } from '../lib/pick'
import {
  addItem, aspectOf, currentOwner, isGroup, joinContent, leaveContent, mergeParts, patchGroup, patchItem, patchMasks, pickGroup, pickMask, placeItem, playAll, putShader,
  openGrid, set, splitMask, toggleOutlines, turnItem, useStore
} from '../store'
import type { Owner } from '../store'
import { t } from '../strings'
import { Choice } from './Choice'
import { EffectTiles, newEffect } from './EffectTiles'
import { FontFields } from './FontFields'
import { GridPanel } from './GridPanel'
import { Icon } from './Icon'
import { MaskList } from './MaskList'
import { Popover } from './Popover'
import { ReactSection } from './ReactSection'
import { ReliefView } from './ReliefView'
import { NoMaskYet, ProjectorPreview } from './ProjectorPreview'
import { ShaderDialog } from './ShaderDialog'
import { Slider } from './Slider'
import { Timeline, contentName } from './Timeline'

export function ContentStep(): React.JSX.Element {
  const state = useStore()
  const { doc, itemId, mode } = state
  const owner = currentOwner(state)
  if (!owner) return <NoMaskYet text={t.content.noMask} />
  const several = [...doc.masks, ...doc.groups].some((o) => rowsOf(o.items).some((r) => r.length > 1))
  return (
    <main className="workspace">
      <section className="stage-column">
        <div className="stage-title">
          <h2>{t.content.shows(owner.name)}</h2>
          {mode === 'show' && (
            <button className="title-button" aria-pressed={state.outlines} title={t.content.outlinesHint} onClick={toggleOutlines}>
              <Icon name={state.outlines ? 'eye' : 'eyeOff'} />
              {t.content.outlines}
            </button>
          )}
          {isGroup(owner) ? <MergeButton group={owner} /> : <SplitMenu mask={owner} />}
          {several && (
            <button className="title-button play" aria-pressed={!itemId && mode === 'show'} onClick={playAll}>
              <Icon name="play" />
              {t.content.play}
            </button>
          )}
        </div>
        <ProjectorPreview />
        <Timeline owner={owner} />
      </section>
      <ContentPanel owner={owner} />
      <ShaderDialog />
    </main>
  )
}

function SplitMenu({ mask }: { mask: Mask }): React.JSX.Element {
  const split = (label: string, icon: 'columns2' | 'rows2' | 'columns3' | 'split', columns: number, rows: number) => ({
    label, icon, onPick: () => splitMask(mask.id, columns, rows)
  })
  return (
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
        split(t.content.splits.grid, 'split', 2, 2),
        { label: t.grid.open, icon: 'cells', onPick: () => openGrid(mask.id) }
      ]}
    >
      <Icon name="split" />
      {t.content.split}
    </Popover>
  )
}

/** Puts a group that was cut from one mask back together. */
function MergeButton({ group }: { group: Group }): React.JSX.Element | null {
  const [first, ...others] = membersOf(group.id, useStore((s) => s.doc.masks))
  const { part } = first
  if (!part || others.some((m) => m.part?.of !== part.of)) return null
  return (
    <button className="title-button" onClick={() => mergeParts(first.id)}>
      <Icon name="merge" />
      {t.content.mergeParts(part.name)}
    </button>
  )
}

function ContentPanel({ owner }: { owner: Owner }): React.JSX.Element {
  const { doc, itemId, adding, grid } = useStore()
  const item = owner.items.find((i) => i.id === itemId)
  const group = isGroup(owner) ? owner : null
  const mask = isGroup(owner) ? null : owner
  const like = mask && shownGroup(mask, doc.groups)
  const masks = group ? membersOf(group.id, doc.masks) : mask ? [mask] : []
  const isInFront = doc.masks.slice(0, doc.masks.indexOf(masks[0])).some((m) => m.visible)
  /** The group this mask could go back to showing. */
  const left = mask && mask.items.length > 0 ? doc.groups.find((g) => g.id === mask.group && g.items.length) : undefined
  if (grid && grid.maskId === owner.id)
    return (
      <aside className="panel">
        <div className="panel-scroll">
          <GridPanel grid={grid} />
        </div>
      </aside>
    )
  return (
    <aside className="panel">
      <div className="panel-scroll" key={item?.id ?? (adding === null ? owner.id : 'adding')}>
        {doc.masks.length > 1 && (
          <section className="group">
            <MaskList
              look={(masks, g) => ((g ?? masks[0]) === owner ? 'active' : '')}
              onPick={(m) => pickMask(m.id)}
              onPickGroup={(g) => pickGroup(g.id)}
            />
          </section>
        )}
        {group && <GroupOptions group={group} />}
        {isInFront && adding === null && (like || owner.items.length > 0 || masks.some((m) => reacts(m, doc.groups))) && (
          <section className="group">
            <Choice<'black' | 'through'>
              label={t.content.dark}
              options={['black', 'through']}
              names={t.content.darks}
              value={masks.every((m) => m.through) ? 'through' : 'black'}
              onChange={(v) => patchMasks(masks.map((m) => m.id), null, { through: v === 'through' })}
            />
          </section>
        )}
        {adding === null && <ReactSection owner={owner} />}
        {like && mask && adding === null ? (
          <section className="group">
            <p>{t.content.likeGroup(like.name)}</p>
            <button className="wide" onClick={() => pickGroup(like.id)}>
              <Icon name="group" />
              {t.content.changeGroup(like.name)}
            </button>
            <button className="wide" onClick={() => set({ adding: 0 })}>
              {t.content.ownContent}
            </button>
          </section>
        ) : item ? (
          <section className="group">
            <ContentEditor item={item} group={group} maskId={mask?.id ?? membersOf(owner.id, doc.masks)[0].id} />
          </section>
        ) : adding !== null || !owner.items.length ? (
          <Gallery adding={owner.items.length || like ? adding : null} group={group} copy={like && mask ? { from: like.name, to: mask.id } : null} />
        ) : (
          <section className="group">
            <p className="muted">{t.content.pickHint}</p>
          </section>
        )}
        {left && mask && (
          <section className="group">
            <button className="wide quiet" onClick={() => joinContent([mask.id])}>
              {t.content.backToGroup(left.name)}
            </button>
          </section>
        )}
      </div>
    </aside>
  )
}

/** How a group's content is spread over its masks, and which of them go their own way. */
function GroupOptions({ group }: { group: Group }): React.JSX.Element {
  const masks = useStore((s) => s.doc.masks)
  const apart = membersOf(group.id, masks).filter((m) => m.items.length)
  if (!group.items.length)
    return (
      <section className="group">
        <p className="muted">{t.content.toAll(group.name)}</p>
      </section>
    )
  return (
    <section className="group">
      <Choice<'each' | 'whole'>
        label={t.content.spread}
        options={['each', 'whole']}
        names={t.content.spreads}
        value={group.whole ? 'whole' : 'each'}
        onChange={(v) => patchGroup(group.id, null, { whole: v === 'whole' })}
      />
      {apart.length > 0 && (
        <>
          <p className="muted">{t.content.differs(apart.length)}</p>
          <button className="wide" onClick={() => joinContent(apart.map((m) => m.id))}>
            {t.content.sameForAll}
          </button>
        </>
      )}
    </section>
  )
}

const newSeed = (): number => NEW_MIX + Math.floor(Math.random() * 1e6)
const newMix = (): Content => ({ ...newEffect('waves'), mix: newSeed() })

function Gallery({ adding, group, copy }: {
  adding: number | 'top' | null
  group: Group | null
  /** Offers to start from what the mask shows now, as part of its group. */
  copy: { from: string; to: string } | null
}): React.JSX.Element {
  return (
    <section className="group">
      <h2>{adding === null || copy ? t.content.choose : adding === 'top' ? t.content.chooseTop : t.content.chooseNext}</h2>
      {group && (
        <button className="big primary" onClick={() => addItem(newMix())}>
          <Icon name="shuffle" />
          {t.content.mix}
        </button>
      )}
      {copy && (
        <button className="wide" onClick={() => leaveContent(copy.to)}>
          {t.content.startFrom(copy.from)}
        </button>
      )}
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
            addItem({ kind: 'text', text: t.content.sample, font: 'Helvetica Neue', color: '#ffffff', size: 35, scroll: 'off', speed: 50 })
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
      <EffectTiles onPick={(e) => addItem(newEffect(e))} onPickShader={(shader) => putShader(shader, null)} />
      {adding !== null && (
        <button className="wide quiet" onClick={() => set({ adding: null })}>
          {t.content.cancel}
        </button>
      )}
    </section>
  )
}

function ContentEditor({ item, group, maskId }: { item: Item; group: Group | null; maskId: string }): React.JSX.Element {
  const c = item.content
  const edit = (key: string | null, patch: Partial<Content>): void =>
    patchItem(item.id, key, { content: { ...c, ...patch } as Content })
  const slider = (key: 'speed' | 'intensity' | 'size' | 'relief' | 'shade', value: number, label = t.content[key]): React.JSX.Element => (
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
  const place = placeOf(c, isGame(c) ? aspectOf(item.id) : 1)
  /** Up is more. Scrolling text has no place in the direction it runs. */
  const position = (axis: 'x' | 'y'): React.ReactNode => {
    const step = allowedStep(c, 1, axis === 'x' ? { x: 1, y: 0 } : { x: 0, y: 1 })
    const sign = axis === 'x' ? 100 : -100
    return (
      place && Math.hypot(step.x, step.y) > 1e-6 && (
        <Slider
          label={axis === 'x' ? t.content.horizontal : t.content.vertical}
          value={Math.round(place[axis] * sign * 10) / 10 + 0}
          min={-100}
          max={100}
          step={0.5}
          unit="%"
          onChange={(v) => placeItem(item.id, axis, { ...place, [axis]: v / sign })}
        />
      )
    )
  }
  const recentre = place && (place.x !== 0 || place.y !== 0) && (
    <button
      className="wide"
      onClick={() => (c.kind === 'text' ? edit(null, { side: undefined, x: undefined, y: undefined }) : placeItem(item.id, null, { ...place, x: 0, y: 0 }))}
    >
      {t.content.recentre}
    </button>
  )
  const zooming = place && (
    <Slider
      label={t.content.size}
      value={Math.round(place.zoom * 100)}
      min={MIN_ZOOM * 100}
      max={MAX_ZOOM * 100}
      unit="%"
      onChange={(v) => placeItem(item.id, 'zoom', { ...place, zoom: v / 100 })}
    />
  )
  if (c.kind === 'color') return <ColorField value={c.color} onChange={(color) => edit('color', { color })} />
  if (c.kind === 'effect')
    return (
      <>
        <h2>{contentName(c, {})}</h2>
        {c.mix === undefined ? (
          <ColorField value={c.color} onChange={(color) => edit('color', { color })} />
        ) : (
          <button className="wide primary" onClick={() => edit(null, { mix: c.mix! + (c.mix! < NEW_MIX ? NEW_MIX : 1) })}>
            <Icon name="shuffle" />
            {t.content.shuffle}
          </button>
        )}
        {slider('speed', c.speed)}
        {slider('intensity', c.intensity)}
        {isGame(c) ? zooming : slider('size', c.size)}
        {canTurn(c) && turning}
        {isGame(c) && <p className="muted">{t.content.gameHint}</p>}
        {isGame(c) && c.place && (
          <button className="wide" onClick={() => edit(null, { place: undefined })}>
            {t.content.fits.fill}
          </button>
        )}
        {slider('relief', reliefOf(c), isSurfaceEffect(c.effect) ? t.content.relief : t.content.follow)}
        {usesRelief(c) && <ReliefView maskId={maskId} />}
        <h2>{c.mix === undefined ? t.content.otherEffect : t.content.oneEffect}</h2>
        {group && c.mix === undefined && (
          <button className="wide" onClick={() => edit(null, { effect: 'waves', mix: newSeed(), relief: undefined })}>
            <Icon name="shuffle" />
            {t.content.mix}
          </button>
        )}
        <EffectTiles
          current={c.mix === undefined ? c.effect : undefined}
          replaces={item.id}
          onPickShader={(shader) => putShader(shader, item.id)}
          onPick={(effect) =>
            edit(null, {
              effect,
              mix: undefined,
              color: c.color === EFFECT_COLOR[c.effect] ? EFFECT_COLOR[effect] : c.color,
              // The slider means something else on the other kind of effect.
              relief: isSurfaceEffect(effect) === isSurfaceEffect(c.effect) ? c.relief : undefined
            })
          }
        />
      </>
    )
  if (c.kind === 'shader')
    return (
      <>
        <ShaderEditor content={c} edit={edit}>
          {slider('speed', c.speed)}
          {slider('intensity', c.intensity)}
          {slider('size', c.size)}
          {turning}
        </ShaderEditor>
        {slider('relief', c.relief, t.content.follow)}
        {usesRelief(c) && <ReliefView maskId={maskId} />}
        <h2>{t.content.otherEffect}</h2>
        <EffectTiles
          current={c.shaderId}
          replaces={item.id}
          onPick={(effect) => edit(null, { ...newEffect(effect), speed: c.speed, intensity: c.intensity, size: c.size, turn: c.turn })}
          onPickShader={(shader) => putShader(shader, item.id)}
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
        <FontFields family={c.font} face={c.face} text={c.text} onChange={(font, face) => edit('font', { font, face })} />
        <ColorField value={c.color} onChange={(color) => edit('color', { color })} />
        {slider('size', c.size)}
        <Slider label={t.content.spacing} value={c.spacing ?? 0} min={-10} max={100} unit="%" onChange={(v) => edit('spacing', { spacing: v || undefined })} />
        <Choice<Scroll>
          label={t.content.scroll}
          options={['off', 'left', 'right', 'up', 'down']}
          names={t.content.scrolls}
          value={c.scroll}
          onChange={(scroll) => edit(null, { scroll })}
        />
        {c.scroll !== 'off' && slider('speed', c.speed)}
        {runsOf(c) !== 'along' && (
          <Choice<Side>
            label={t.content.side}
            options={['left', 'middle', 'right']}
            names={t.content.sides}
            value={c.side ?? 'middle'}
            onChange={(side) => edit(null, withSide(c, side))}
          />
        )}
        {position('x')}
        {position('y')}
        {recentre}
        {turning}
        <p className="muted">{t.content.textHint}</p>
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
      {zooming}
      {turning}
      <p className="muted">{t.content.placeHint}</p>
      {recentre}
      <Slider label={t.content.tile} value={c.tiles ?? 1} min={1} max={MAX_TILES} unit="×" onChange={(v) => edit('tiles', { tiles: v > 1 ? v : undefined })} />
      {(['runX', 'runY'] as const).map((key) => (
        <Slider key={key} label={t.content[key]} value={c[key] ?? 0} min={-100} max={100} unit="" onChange={(v) => edit(key, { [key]: v || undefined })} />
      ))}
      {!!(c.runX || c.runY) && (
        <button className="wide" onClick={() => edit(null, { runX: undefined, runY: undefined })}>
          {t.content.standStill}
        </button>
      )}
      <Choice<'own' | 'mine'>
        label={t.shader.colors}
        options={['own', 'mine']}
        names={t.shader.whoseColors}
        value={c.color ? 'mine' : 'own'}
        onChange={(v) => edit(null, { color: v === 'own' ? undefined : COLORS[0] })}
      />
      {c.color && <ColorField value={c.color} onChange={(color) => edit('color', { color })} />}
      {slider('relief', reliefOf(c), t.content.follow)}
      {slider('shade', c.shade ?? 0)}
      {usesRelief(c) && <ReliefView maskId={maskId} />}
    </>
  )
}

/** The controls of a pasted shader: the usual ones, then those found in its code. */
function ShaderEditor({ content: c, edit, children }: {
  content: Extract<Content, { kind: 'shader' }>
  edit: (key: string | null, patch: Partial<Content>) => void
  children: React.ReactNode
}): React.JSX.Element {
  const shader = useStore((s) => s.doc.shaders[c.shaderId])
  const isKept = useStore((s) => s.shaders.some((o) => o.id === c.shaderId))
  const source = shader && sourceOf(shader)
  const put = (key: string, value: ParamValue): void => edit(`value-${key}`, { values: { ...c.values, [key]: value } })
  return (
    <>
      <h2>{shader?.name}</h2>
      {!source?.usesColor && (
        <Choice<'own' | 'mine'>
          label={t.shader.colors}
          options={['own', 'mine']}
          names={t.shader.whoseColors}
          value={c.color === null ? 'own' : 'mine'}
          onChange={(v) => edit(null, { color: v === 'own' ? null : COLORS[0] })}
        />
      )}
      {c.color !== null && <ColorField value={c.color} onChange={(color) => edit('color', { color })} />}
      {children}
      {source?.params.map((p) => {
        const set = c.values[p.key]
        const value = typeof set === typeof p.start ? set : p.start
        if (p.type === 'color') return <ColorField key={p.key} label={paramLabel(p)} value={value as string} onChange={(v) => put(p.key, v)} />
        if (p.type === 'switch')
          return (
            <Choice<'off' | 'on'>
              key={p.key}
              label={paramLabel(p)}
              options={['off', 'on']}
              names={t.shader.switches}
              value={value ? 'on' : 'off'}
              onChange={(v) => put(p.key, v === 'on')}
            />
          )
        const step = p.whole ? 1 : 10 ** Math.floor(Math.log10((p.max - p.min) / 50))
        return (
          <Slider key={p.key} label={paramLabel(p)} value={value as number} min={p.min} max={p.max} step={step} unit="" onChange={(v) => put(p.key, v)} />
        )
      })}
      {Object.keys(c.values).length > 0 && (
        <button className="wide" onClick={() => edit(null, { values: {} })}>
          {t.shader.reset}
        </button>
      )}
      <button className="wide" onClick={() => set({ shaderDraft: { code: shader?.code ?? '', shader, replaces: null } })}>
        <Icon name="code" />
        {t.shader.edit}
      </button>
      {shader && !isKept && (
        <button className="wide" onClick={() => keepShader(shader)}>
          {t.shader.keep}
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

function ColorField({ label = t.content.color, value, onChange }: { label?: string; value: string; onChange: (color: string) => void }): React.JSX.Element {
  return (
    <label className="field color-field">
      <span>{label}</span>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
