import { useCallback, useEffect, useRef, useState } from 'react'
import { MODEL_NAMES } from '../../shared/models'
import { readShader } from '../../shared/shader'
import type { ModelName } from '../../shared/models'
import type { LoadedPhoto, MenuCommand, ModelStatus } from '../../shared/types'
import { AboutDialog } from './components/AboutDialog'
import { AlignStep } from './components/AlignStep'
import { ContentStep } from './components/ContentStep'
import { Icon } from './components/Icon'
import { MaskStep } from './components/MaskStep'
import { MusicButton } from './components/MusicPanel'
import { PhotoStep } from './components/PhotoStep'
import { connectAutosave } from './lib/autosave'
import { holdsSvg, takeOutlines, takeSvgFile } from './lib/outlines'
import { decodePhoto } from './lib/photo'
import { dropContent } from './lib/pick'
import { EMPTY_DOC, deserialize, serialize } from './lib/project'
import { connectReliefs } from './lib/reliefs'
import { loadShaders } from './lib/shaders'
import { connectSound } from './lib/sound'
import { connectOutput } from './lib/sync'
import { currentOwner, goTo, loadDoc, nudge, nudgeItem, redoChange, removeItem, set, setOutput, setPhoto, toggleMode, undoChange, useStore } from './store'
import type { Step } from './store'
import { t } from './strings'

const get = useStore.getState
const STEPS: Step[] = ['photo', 'mask', 'align', 'content']

const setModel = (name: ModelName, status: ModelStatus): void => set({ models: { ...get().models, [name]: status } })

/** Downloads whatever is not on this Mac yet, one after the other. */
async function fetchModels(): Promise<void> {
  for (const name of MODEL_NAMES) setModel(name, await window.api.modelStatus(name))
  for (const name of MODEL_NAMES) if (get().models[name].state !== 'ready') await window.api.downloadModel(name)
}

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

/** Keys and pasted text are then meant for that window, not for what is behind it. */
const isDialogOpen = (): boolean => !!document.querySelector('dialog[open]')

async function runCommand(command: MenuCommand): Promise<void> {
  const inText = isTyping(document.activeElement)
  if (command === 'undo') return inText ? void document.execCommand('undo') : undoChange()
  if (command === 'redo') return inText ? void document.execCommand('redo') : redoChange()
  if (command === 'open') return openProject()
  if (command === 'save' || command === 'saveAs') return save(command === 'saveAs')
  if (command === 'about' || command === 'update') {
    set({ about: true })
    return command === 'update' ? window.api.checkForUpdate() : undefined
  }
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
  const { step, mode, itemId } = get()
  if (step !== 'align' && step !== 'content') return false
  const arrow = ARROWS[key]
  const by = shift ? 10 : 1
  if (key === ' ') toggleMode()
  else if (step === 'content' && (key === 'Delete' || key === 'Backspace')) {
    if (!itemId) return false
    removeItem(itemId)
  } else if (step === 'content' && mode === 'show') return !!arrow && nudgeItem(arrow[0] * by, arrow[1] * by)
  else if (arrow) nudge(arrow[0] * by, arrow[1] * by)
  else if (/^[1-4]$/.test(key)) set({ selected: `c${Number(key) - 1}` })
  else return false
  return true
}

const SHADER_FILE = /\.(glsl|frag|fs|fsh|isf)$/i

const lookAt = (code: string, fileName?: string): void => set({ shaderDraft: { code, shader: null, replaces: null, fileName } })

const report = (tookOutlines: boolean): void => {
  if (!tookOutlines) set({ error: t.errors.svg })
}

export function App(): React.JSX.Element {
  const { step, doc, savedDoc, fileName, history, mode, error, notice, draft, about } = useStore()
  const [ready, setReady] = useState(false)
  const [drop, setDrop] = useState<{ together: boolean; many: boolean; outlines: boolean } | null>(null)
  const dropTimer = useRef(0)
  const owner = useStore(currentOwner)
  const addsContent = step === 'content' && !!owner
  const choose = useCallback(() => void takePhoto(() => window.api.choosePhoto()), [])

  useEffect(() => {
    const off = [
      window.api.onMenu((c) => void runCommand(c)),
      window.api.onOutputStatus(setOutput),
      window.api.onModelStatus(({ name, status }) => setModel(name, status)),
      connectOutput(handleKey),
      connectReliefs(),
      connectSound()
    ]
    void window.api.outputStatus().then(setOutput)
    void fetchModels()
    void loadShaders()
    void window.api
      .loadAutosave()
      .then(async (text) => text && loadDoc(await deserialize(text), null, false))
      .catch((e) => console.warn('Autosave could not be restored', e))
      .finally(() => setReady(true))
    return () => off.forEach((fn) => fn())
  }, [])

  useEffect(() => (ready ? connectAutosave() : undefined), [ready])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target
      if (e.metaKey || e.ctrlKey || e.altKey || isDialogOpen()) return
      if (isTyping(el) || el instanceof HTMLSelectElement) return
      if (el instanceof HTMLInputElement && (el.type !== 'range' || ![' ', 'Delete', 'Backspace'].includes(e.key))) return
      if (handleKey(e.key, e.shiftKey)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // An SVG copied from a chat or a drawing program can be pasted straight into the photo, and shader code into the content.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      const text = e.clipboardData?.getData('text') ?? ''
      if (isTyping(e.target) || !get().doc.photo || isDialogOpen()) return
      if (holdsSvg(text)) report(takeOutlines(text, null))
      else if (get().step === 'content' && currentOwner(get()) && readShader(text)) lookAt(text)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  // Buttons take Space on key up, so cancel that too while Space means Align/Show.
  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.key === ' ' && !isDialogOpen() && ['align', 'content'].includes(get().step) && e.target instanceof HTMLButtonElement) e.preventDefault()
    }
    window.addEventListener('keyup', onKeyUp)
    return () => window.removeEventListener('keyup', onKeyUp)
  }, [])

  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        const { items } = e.dataTransfer
        const outlines = !!doc.photo && items[0]?.type === 'image/svg+xml'
        const next = { together: e.clientX > window.innerWidth / 2, many: items.length > 1, outlines }
        setDrop((old) => (old && old.together === next.together && old.many === next.many && old.outlines === outlines ? old : next))
        // Drags that leave the window or are cancelled do not say so. They just go quiet.
        clearTimeout(dropTimer.current)
        dropTimer.current = window.setTimeout(() => setDrop(null), 600)
      }}
      onDrop={(e) => {
        e.preventDefault()
        clearTimeout(dropTimer.current)
        setDrop(null)
        const files = [...e.dataTransfer.files]
        if (!files.length) return
        const svg = doc.photo && files.find((f) => /\.svg$/i.test(f.name))
        if (svg) return void takeSvgFile(svg).then(report)
        // Here a dropped picture is something to project, not a new wall.
        if (addsContent) {
          const code = files.find((f) => SHADER_FILE.test(f.name))
          if (code) return void code.text().then((text) => lookAt(text, code.name))
          const choice = files.length > 1 || owner.items.length > 0
          void dropContent(files, choice && e.clientX > window.innerWidth / 2)
        } else void takePhoto(() => window.api.readPhoto(files[0]))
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
      {drop && (
        <div className="drop-overlay">
          {drop.outlines ? (
            <div className="over">{t.svg.drop}</div>
          ) : addsContent && (drop.many || owner.items.length > 0) ? (
            <>
              <div className={drop.together ? '' : 'over'}>{drop.many ? t.content.dropInTurn : t.content.dropNext}</div>
              <div className={drop.together ? 'over' : ''}>{drop.many ? t.content.dropTogether : t.content.dropOnTop}</div>
            </>
          ) : (
            <div className="over">{addsContent ? t.content.drop : t.photo.title}</div>
          )}
        </div>
      )}
      {about && <AboutDialog onClose={() => set({ about: false })} />}
      {notice && !error && (
        <div className="toast calm" role="status">
          {notice.text}
          {notice.undo && (
            <button
              onClick={() => {
                notice.undo!()
                set({ notice: null })
              }}
            >
              {t.undo}
            </button>
          )}
          <button onClick={() => set({ notice: null })}>{t.dismiss}</button>
        </div>
      )}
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
  const models = useStore((s) => s.models)
  const name = MODEL_NAMES.find((n) => models[n].state === 'downloading' || models[n].state === 'error')
  const model = name && models[name]
  if (!model) return null
  if (model.state === 'error')
    return (
      <div className="model-bar failed" role="alert">
        <span>{t.model.failed[name]}</span>
        <button onClick={() => void fetchModels()}>{t.model.retry}</button>
      </div>
    )
  if (model.state !== 'downloading') return null
  const mb = (n: number): number => Math.round(n / 1e6)
  return (
    <div className="model-bar" role="status">
      <span>{t.model.downloading[name]}</span>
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
              {projectors.length > 1 ? t.output.startOn(d.label) : t.output.start}
            </button>
          ))}
          <button className="big" onClick={() => void window.api.openOutput(null)}>
            {t.output.preview}
          </button>
          {!projectors.length && <p className="muted">{t.output.none}</p>}
        </>
      )}
      {showMode && <MusicButton />}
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
