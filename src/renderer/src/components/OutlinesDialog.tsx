import { useEffect, useMemo, useRef, useState } from 'react'
import { readSvg } from '../../../shared/svg'
import { rulerPicture, takeOutlines, takeSvgFile } from '../lib/outlines'
import { useStore } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'

/** Takes an SVG file, or gets one from an AI in three steps: give it the photo, give it the request, bring back its answer. */
export function OutlinesDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const photo = useStore((s) => s.doc.photo)!
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [what, setWhat] = useState('')
  const [answer, setAnswer] = useState('')
  const [copied, setCopied] = useState<'photo' | 'request' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const found = useMemo(() => readSvg(answer, photo).outlines.length, [answer, photo])

  useEffect(() => dialog.current!.showModal(), [])

  const take = async (svg: File | undefined): Promise<void> => {
    if (!svg) return
    if (await takeSvgFile(svg)) onClose()
    else setFileProblem(t.errors.svg)
  }

  const copy = async (part: 'photo' | 'request'): Promise<void> => {
    setProblem(null)
    try {
      await navigator.clipboard.write([
        new ClipboardItem(
          part === 'photo'
            ? { 'image/png': rulerPicture(photo, 'image/png') }
            : { 'text/plain': t.svg.request(photo.width, photo.height, what.trim() || t.svg.everything) }
        )
      ])
      setCopied(part)
    } catch {
      setProblem(t.errors.copy)
    }
  }

  const savePhoto = async (): Promise<void> => {
    setProblem(null)
    try {
      const picture = await rulerPicture(photo, 'image/jpeg')
      await window.api.savePicture(`${photo.name}.jpg`, new Uint8Array(await picture.arrayBuffer()))
    } catch {
      setProblem(t.errors.save)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="big-dialog outlines-dialog"
      aria-labelledby="outlines-title"
      onClose={onClose}
      onDragOver={(e) => {
        e.stopPropagation()
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        e.stopPropagation()
        const files = [...e.dataTransfer.files]
        if (!files.length) return
        e.preventDefault()
        setOver(false)
        void take(files.find((f) => /\.svg$/i.test(f.name)) ?? files[0])
      }}
    >
      <header>
        <h1 id="outlines-title">{t.svg.title}</h1>
        <button className="icon-button" aria-label={t.svg.close} title={t.svg.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <p className="muted">{t.svg.intro}</p>
      <div className={over ? 'drop-file over' : 'drop-file'}>
        <button className="primary" onClick={() => file.current!.click()}>
          <Icon name="import" />
          {t.svg.chooseFile}
        </button>
        <span className="muted">{t.svg.orDrop}</span>
        <input
          ref={file}
          type="file"
          accept=".svg"
          hidden
          onChange={(e) => {
            const [svg] = e.target.files ?? []
            e.target.value = ''
            void take(svg)
          }}
        />
      </div>
      {fileProblem && <p className="problem" role="alert">{fileProblem}</p>}
      <h2 className="ask-title">{t.svg.askTitle}</h2>
      <p className="muted">{t.svg.askIntro}</p>
      <ol>
        <li>
          <h3>{t.svg.givePhoto}</h3>
          <p className="muted">{t.svg.ruler}</p>
          <div className="buttons">
            <button onClick={() => void copy('photo')}>{copied === 'photo' ? t.svg.copied : t.svg.copyPhoto}</button>
            <button onClick={() => void savePhoto()}>{t.svg.savePhoto}</button>
          </div>
        </li>
        <li>
          <h3>{t.svg.giveRequest}</h3>
          <div className="buttons">
            <input
              aria-label={t.svg.what}
              placeholder={t.svg.whatExample}
              value={what}
              maxLength={200}
              onChange={(e) => {
                setWhat(e.target.value)
                setCopied(null)
              }}
            />
            <button onClick={() => void copy('request')}>{copied === 'request' ? t.svg.copied : t.svg.copyRequest}</button>
          </div>
        </li>
        <li>
          <h3>{t.svg.bringBack}</h3>
          <textarea rows={4} aria-label={t.svg.answer} placeholder={t.svg.answer} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <div className="buttons">
            <button
              className="primary"
              disabled={!found}
              onClick={() => {
                if (takeOutlines(answer, null)) onClose()
              }}
            >
              {found ? t.svg.make(found) : t.svg.makeNone}
            </button>
          </div>
          {answer.trim() && !found && <p className="muted" role="status">{t.svg.noneYet}</p>}
        </li>
      </ol>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </dialog>
  )
}
