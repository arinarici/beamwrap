import { useEffect, useRef, useState } from 'react'
import type { UpdateStatus } from '../../../shared/types'
import { CREATOR, REPO } from '../../../shared/update'
import icon from '../../../../build/icon.png'
import { t } from '../strings'
import { Icon } from './Icon'

const mb = (n: number): number => Math.round(n / 1e6)

/** What this app is, who made it, and whether there is a newer one. */
export function AboutDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null)
  const [version, setVersion] = useState('')
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'unknown' })

  useEffect(() => {
    dialog.current!.showModal()
    const off = window.api.onUpdateStatus(setUpdate)
    void window.api.version().then(setVersion)
    void window.api.updateStatus().then(setUpdate)
    return off
  }, [])

  return (
    <dialog ref={dialog} className="big-dialog about-dialog" aria-labelledby="about-title" onClose={onClose}>
      <button className="icon-button" aria-label={t.about.close} title={t.about.close} onClick={onClose}>
        <Icon name="close" />
      </button>
      <img src={icon} alt="" />
      <h1 id="about-title">{t.appName}</h1>
      <p className="muted">{version && t.about.version(version)}</p>
      <p>{t.about.by(CREATOR)}</p>
      <a href={`https://github.com/${REPO}`} target="_blank" rel="noreferrer">
        {t.about.source}
      </a>
      <div className="update">
        <UpdatePart update={update} />
      </div>
    </dialog>
  )
}

function UpdatePart({ update }: { update: UpdateStatus }): React.JSX.Element {
  if (update.state === 'downloading')
    return (
      <>
        <progress max={update.total || undefined} value={update.total ? update.received : undefined} />
        <p role="status">{t.about.downloading(mb(update.received), mb(update.total))}</p>
      </>
    )
  if (update.state === 'opened') return <p role="status">{t.about.opened(update.version)}</p>
  if (update.state === 'available')
    return (
      <>
        <p role="status">{t.about.available(update.version)}</p>
        <button
          className="primary"
          onClick={() => void (update.canDownload ? window.api.downloadUpdate() : window.open(`https://github.com/${REPO}/releases/latest`))}
        >
          {update.canDownload ? t.about.download : t.about.seePage}
        </button>
      </>
    )
  const failed = update.state === 'failed'
  return (
    <>
      <button disabled={update.state === 'checking'} onClick={() => void window.api.checkForUpdate()}>
        {t.about.check}
      </button>
      <p className={failed ? '' : 'muted'} role="status">
        {update.state === 'unknown' ? t.about.asksOnly : update.state === 'failed' ? t.about.failed[update.while] : t.about[update.state]}
      </p>
    </>
  )
}
