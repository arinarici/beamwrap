import { goTo, set, useStore } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'

interface Props {
  onChoose: () => void
  onOpen: () => void
}

export function PhotoStep({ onChoose, onOpen }: Props): React.JSX.Element {
  const photo = useStore((s) => s.doc.photo)
  return (
    <main className="photo-step">
      <div className="drop-zone">
        <Icon name="photo" />
        <h1>{photo ? t.photo.replaceTitle : t.photo.title}</h1>
        <p>{photo ? t.photo.replaceHint : t.photo.hint}</p>
        <div className="row">
          {photo && (
            <button className="big primary" onClick={() => goTo('mask')}>
              {t.photo.next}
            </button>
          )}
          <button className={photo ? 'big' : 'big primary'} onClick={onChoose}>
            {photo ? t.photo.replace : t.photo.choose}
          </button>
          {!photo && (
            <button className="big" onClick={onOpen}>
              {t.photo.openProject}
            </button>
          )}
        </div>
      </div>
      <button className="link about-button" onClick={() => set({ about: true })}>
        {t.about.button}
      </button>
    </main>
  )
}
