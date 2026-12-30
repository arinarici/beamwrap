import { BANDS, rangeOf } from '../../../shared/bands'
import type { Range } from '../../../shared/bands'
import type { SoundSource } from '../../../shared/types'
import { startSound, stopSound } from '../lib/sound'
import { set, useStore } from '../store'
import type { Sound } from '../store'
import { t } from '../strings'
import { Bands } from './Bands'
import { Choice } from './Choice'
import { Icon } from './Icon'

const RANGES: Range[] = ['bass', 'mid', 'treble']
const WIDTHS = RANGES.map((r) => `${Array.from({ length: BANDS }, (_, i) => rangeOf(i)).filter((o) => o === r).length}fr`).join(' ')

/** Opens what there is to know and to choose about the music. */
export function MusicButton(): React.JSX.Element {
  const { state } = useStore((s) => s.sound)
  return (
    <>
      <button className="big music-button" popoverTarget="music" title={t.music.hint}>
        <Icon name="music" />
        {t.music.button}
        {state === 'on' && <Bands count={8} />}
      </button>
      <MusicPanel />
    </>
  )
}

function MusicPanel(): React.JSX.Element {
  const sound = useStore((s) => s.sound)
  const { source, state } = sound
  const isRunning = state === 'on' || state === 'starting'
  const listenTo = (next: SoundSource): void => {
    if (state === 'off') set({ sound: { ...sound, source: next, instead: false } })
    else if (next !== source) void startSound(next)
  }
  return (
    <div
      id="music"
      popover="auto"
      className="music-panel"
      role="dialog"
      aria-label={t.music.title}
      // The app's own shortcuts, such as Space for Show mode, wait while this is open.
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <h2>{t.music.title}</h2>
      <div className="heard">
        <Bands />
        <div className="ranges" style={{ gridTemplateColumns: WIDTHS }}>
          {RANGES.map((r) => (
            <small key={r}>{t.music.ranges[r]}</small>
          ))}
        </div>
      </div>
      <Status sound={sound} />
      <Choice<SoundSource>
        label={t.music.source}
        options={['mac', 'microphone']}
        names={t.music.sources}
        value={source}
        onChange={listenTo}
      />
      {sound.instead && <p className="muted">{t.music.tooOld}</p>}
      <button className={isRunning ? 'big' : 'big primary'} onClick={() => (isRunning ? stopSound() : void startSound(source))}>
        {isRunning ? t.music.stop : state === 'off' ? t.music.start : t.music.again}
      </button>
      <p className="muted">{t.music.privacy}</p>
    </div>
  )
}

function Status({ sound: { source, state, hears } }: { sound: Sound }): React.JSX.Element {
  const settings = (
    <button className="wide" onClick={() => void window.api.openSoundSettings(source)}>
      {t.music.settings}
    </button>
  )
  if (state === 'denied')
    return (
      <>
        <p className="warning" role="alert">
          {t.music.denied[source]}
        </p>
        {settings}
      </>
    )
  if (state === 'missing' || state === 'failed')
    return (
      <p className="warning" role="alert">
        {t.music[state]}
      </p>
    )
  return (
    <>
      <p role="status" className={hears === 'music' ? 'works' : ''}>
        {state !== 'on' ? t.music[state] : hears === 'nothing' ? t.music.nothing[source] : t.music[hears]}
      </p>
      {hears === 'nothing' && settings}
    </>
  )
}
