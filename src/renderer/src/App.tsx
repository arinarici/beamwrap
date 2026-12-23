import { useCallback, useEffect, useState } from 'react'
import type { LoadedPhoto, MenuCommand } from '../../shared/types'
import { AlignStep } from './components/AlignStep'
import { ContentStep } from './components/ContentStep'
import { Icon } from './components/Icon'
import { MaskStep } from './components/MaskStep'
import { PhotoStep } from './components/PhotoStep'
import { decodePhoto } from './lib/photo'
import { dropContent } from './lib/pick'
import { EMPTY_DOC, deserialize, serialize } from './lib/project'
import { connectOutput } from './lib/sync'
import { goTo, loadDoc, nudge, redoChange, set, setOutput, setPhoto, toggleMode, undoChange, useStore } from './store'
import type { Step } from './store'
import { t } from './strings'

const get = useStore.getState
const STEPS: Step[] = ['photo', 'mask', 'align', 'content']

async function mayDiscard(): Promise<boolean> {
  const { doc, savedDoc } = get()
  return doc === savedDoc || !doc.photo || window.api.confirmDiscard()
}

async function takePhoto(load: () => Promise<LoadedPhoto | null>): Promise<void> {
  try {
    const file = await load()
    if (file) setPhoto(await decodePhoto(file.name, file.data))
  } catch {
    set({ error: t.errors.photo })
  }
}

async function openProject(): Promise<void> {
  if (!(await mayDiscard())) return
  try {
    const file = await window.api.openProject()
    if (file) loadDoc(await deserialize(file.text), file.name, true)
  } catch {
    // Saving must not overwrite the file that failed to open.
    await window.api.forgetProjectPath()
    set({ error: t.errors.project, fileName: null })
  }
}

async function save(saveAs: boolean): Promise<void> {
  const { doc } = get()
  if (!doc.photo) return
  try {
    const name = await window.api.saveProject(await serialize(doc), saveAs)
    if (name) set({ fileName: name, savedDoc: doc })
  } catch {
    set({ error: t.errors.save })
  }
}

/** Whether keys pressed in this element belong to it. */
const isTyping = (el: EventTarget | null): boolean =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')

async function runCommand(command: MenuCommand): Promise<void> {
  const inText = isTyping(document.activeElement)
  if (command === 'undo') return inText ? void document.execCommand('undo') : undoChange()
  if (command === 'redo') return inText ? void document.execCommand('redo') : redoChange()
  if (command === 'open') return openProject()
  if (command === 'save' || command === 'saveAs') return save(command === 'saveAs')
  if (await mayDiscard()) {
    await window.api.forgetProjectPath()
    loadDoc(EMPTY_DOC, null, true)
  }
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
}

/** Shared by the control panel and the projector window. */
function handleKey(key: string, shift: boolean): boolean {
  const { step, mode } = get()
  if (step !== 'align' && step !== 'content') return false
  const arrow = ARROWS[key]
  if (key === ' ') toggleMode()
  else if (step === 'content' && mode === 'show') return false
  else if (arrow) nudge(arrow[0] * (shift ? 10 : 1), arrow[1] * (shift ? 10 : 1))
  else if (/^[1-4]$/.test(key)) set({ selected: `c${Number(key) - 1}` })
  else return false
  return true
}

export function App(): React.JSX.Element {
  const { step, doc, savedDoc, fileName, history, mode, error, draft } = useStore()
  const [ready, setReady] = useState(false)
  const [dragging, setDragging] = useState(false)
  const choose = useCallback(() => void takePhoto(() => window.api.choosePhoto()), [])

  useEffect(() => {
    const off = [
      window.api.onMenu((c) => void runCommand(c)),
      window.api.onOutputStatus(setOutput),
      window.api.onModelStatus((model) => set({ model })),
      connectOutput(handleKey)
    ]
    void window.api.outputStatus().then(setOutput)
    void window.api.modelStatus().then((model) => {
      set({ model })
      if (model.state === 'missing') void window.api.downloadModel()
    })
    void window.api
      .loadAutosave()
      .then(async (text) => text && loadDoc(await deserialize(text), null, false))
      .catch((e) => console.warn('Autosave could not be restored', e))
      .finally(() => setReady(true))
    return () => off.forEach((fn) => fn())
  }, [])

  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => void serialize(doc).then(window.api.autosave), 1000)
    return () => clearTimeout(timer)
  }, [doc, ready])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (isTyping(el) || el instanceof HTMLSelectElement) return
      if (el instanceof HTMLInputElement && (el.type !== 'range' || e.key !== ' ')) return
      if (handleKey(e.key, e.shiftKey)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Buttons take Space on key up, so cancel that too while Space means Align/Show.
  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.key === ' ' && ['align', 'content'].includes(get().step) && e.target instanceof HTMLButtonElement) e.preventDefault()
    }
    window.addEventListener('keyup', onKeyUp)
    return () => window.removeEventListener('keyup', onKeyUp)
  }, [])

  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (!file) return
        // Here a dropped picture is something to project, not a new wall.
        if (step === 'content' && doc.masks.length) void dropContent(file)
        else void takePhoto(() => window.api.readPhoto(file))
      }}
    >
      <header>
        <div className="project">
          <strong>{fileName ?? t.untitled}</strong>
          {doc !== savedDoc && doc.photo && <i className="unsaved" title={t.unsaved} aria-label={t.unsaved} />}
        </div>
        <nav>
          {STEPS.map((s, i) => (
            <button
              key={s}
              className={`step${s === step ? ' active' : ''}`}
              aria-current={s === step ? 'step' : undefined}
              disabled={s !== 'photo' && !doc.photo}
              onClick={() => goTo(s)}
            >
              <b>{i + 1}</b>
              {t.steps[s]}
            </button>
          ))}
        </nav>
        <div className="actions">
          <button className="icon-button" aria-label={t.undo} title={t.undo} disabled={!history.past.length && !draft.length} onClick={undoChange}>
            <Icon name="undo" />
          </button>
          <button className="icon-button" aria-label={t.redo} title={t.redo} disabled={!history.future.length} onClick={redoChange}>
            <Icon name="redo" />
          </button>
          <button disabled={!doc.photo} onClick={() => void save(false)}>
            {t.save}
          </button>
        </div>
      </header>
      <ModelBar />
      {!ready ? <main /> : step === 'photo' || !doc.photo ? (
        <PhotoStep onChoose={choose} onOpen={() => void openProject()} />
      ) : step === 'mask' ? (
        <MaskStep />
      ) : step === 'align' ? (
        <AlignStep />
      ) : (
        <ContentStep />
      )}
      <OutputBar mode={mode} showMode={step === 'align' || step === 'content'} />
      {dragging && <div className="drop-overlay">{step === 'content' ? t.content.drop : t.photo.title}</div>}
      {error && (
        <div className="toast" role="alert">
          {error}
          <button onClick={() => set({ error: null })}>{t.dismiss}</button>
        </div>
      )}
    </div>
  )
}

function ModelBar(): React.JSX.Element | null {
  const model = useStore((s) => s.model)
  if (model.state === 'error')
    return (
      <div className="model-bar failed" role="alert">
        <span>{t.model.failed}</span>
        <button onClick={() => void window.api.downloadModel()}>{t.model.retry}</button>
      </div>
    )
  if (model.state !== 'downloading') return null
  const mb = (n: number): number => Math.round(n / 1e6)
  return (
    <div className="model-bar" role="status">
      <span>{t.model.downloading}</span>
      <progress max={model.total} value={model.received} />
      <span className="numbers">{t.model.progress(mb(model.received), mb(model.total))}</span>
    </div>
  )
}

function OutputBar({ mode, showMode }: { mode: 'align' | 'show'; showMode: boolean }): React.JSX.Element {
  const output = useStore((s) => s.output)
  const projectors = output.displays.filter((d) => !d.isMain)
  return (
    <footer>
      {output.open ? (
        <button className="big" onClick={() => void window.api.closeOutput()}>
          <i className="live" />
          {t.output.stop}
        </button>
      ) : (
        <>
          {projectors.map((d) => (
            <button key={d.id} className="big primary" onClick={() => void window.api.openOutput(d.id)}>
              {t.output.start(d.label)}
            </button>
          ))}
          <button className="big" onClick={() => void window.api.openOutput(null)}>
            {t.output.preview}
          </button>
          {!projectors.length && <p className="muted">{t.output.none}</p>}
        </>
      )}
      {showMode && (
        <div className="segmented mode">
          <button aria-pressed={mode === 'align'} onClick={() => set({ mode: 'align' })}>
            {t.output.align}
          </button>
          <button aria-pressed={mode === 'show'} onClick={() => set({ mode: 'show' })}>
            {t.output.show}
          </button>
          <kbd>{t.output.toggle}</kbd>
        </div>
      )}
    </footer>
  )
}
