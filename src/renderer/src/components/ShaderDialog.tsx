import { useEffect, useRef, useState } from 'react'
import { ownContent } from '../../../shared/content'
import type { Shader } from '../../../shared/shader'
import { checkShader, freeName, keepShader, paramLabel } from '../lib/shaders'
import type { Check } from '../lib/shaders'
import { SceneRenderer } from '../lib/gl'
import { putShader, set, useStore } from '../store'
import { t } from '../strings'
import { Icon } from './Icon'

/** Below this many pictures a second movement looks jerky. */
const SMOOTH = 30
/** Slower than this could stall everything else on the screen. */
const USABLE = 2

/** Makes an effect of pasted code, or changes one. */
export function ShaderDialog(): React.JSX.Element | null {
  const draft = useStore((s) => s.shaderDraft)
  return draft && <Dialog key={draft.shader?.id ?? 'new'} {...draft} />
}

function Dialog({ code: given, shader, replaces, fileName: from = '' }: {
  code: string
  shader: Shader | null
  replaces: string | null
  fileName?: string
}): React.JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [what, setWhat] = useState('')
  const [code, setCode] = useState(given)
  const [fileName, setFileName] = useState(from)
  const [name, setName] = useState(shader?.name ?? '')
  const [copied, setCopied] = useState<'request' | 'errors' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  /** What came of the code as it is now. Undefined until it was looked at, null when it holds no shader. */
  const [check, setCheck] = useState<Check | null | undefined>(undefined)
  /** The last code that worked, for the preview. */
  const [shown, setShown] = useState<Shader | null>(null)

  const close = (): void => set({ shaderDraft: null })
  useEffect(() => dialog.current!.showModal(), [])

  useEffect(() => {
    setCheck(undefined)
    if (!code.trim()) {
      setChecking(false)
      return
    }
    let current = true
    setChecking(true)
    const timer = setTimeout(() => {
      void checkShader(code).catch(() => undefined).then((result) => {
        if (!current) return
        setProblem(result === undefined ? t.shader.noGraphics : null)
        setCheck(result)
        setChecking(false)
        if (result && !result.errors.length && result.rate >= USABLE) setShown({ id: 'preview', name: '', code, fixed: result.fixed })
      })
    }, 250)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [code])

  const copy = async (part: 'request' | 'errors', text: string): Promise<void> => {
    setProblem(null)
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })])
      setCopied(part)
    } catch {
      setProblem(t.errors.copy)
    }
  }

  const errors = check?.errors.slice(0, 4) ?? []
  const pasted = code.split('\n')
  const works = !!check && !errors.length && check.rate >= USABLE
  const finalName = name.trim() || freeName(check?.source.name || fileName.replace(/\.\w+$/, '').slice(0, 40) || t.shader.unnamed)

  const save = (): void => {
    const made: Shader = { id: shader?.id ?? crypto.randomUUID(), name: finalName, code, fixed: check!.fixed }
    keepShader(made)
    putShader(made, shader ? 'everywhere' : replaces)
    // To its sliders.
    document.querySelector('.panel-scroll')?.scrollTo(0, 0)
    close()
  }

  return (
    <dialog ref={dialog} className="big-dialog shader-dialog" aria-labelledby="shader-title" onClose={close}>
      <header>
        <h1 id="shader-title">{shader ? t.shader.change(shader.name) : t.shader.title}</h1>
        <button className="icon-button" aria-label={t.svg.close} title={t.svg.close} onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      <p className="muted">{t.shader.intro}</p>
      <div className="columns">
        <ol>
          <li>
            <h2>{shader ? t.shader.askChange : t.shader.ask}</h2>
            <div className="buttons">
              <input
                aria-label={shader ? t.shader.askChange : t.shader.ask}
                placeholder={shader ? t.shader.changeExample : t.shader.example}
                value={what}
                maxLength={400}
                onChange={(e) => {
                  setWhat(e.target.value)
                  setCopied(null)
                }}
              />
              <button
                onClick={() => {
                  const wish = what.trim() || (shader ? t.shader.changeExample : t.shader.example)
                  void copy('request', t.shader.request(wish, shader ? code : null))
                }}
              >
                {copied === 'request' ? t.svg.copied : t.svg.copyRequest}
              </button>
            </div>
          </li>
          <li>
            <h2>{t.shader.paste}</h2>
            <textarea
              rows={12}
              spellCheck={false}
              aria-label={t.shader.code}
              placeholder={t.shader.code}
              value={code}
              onChange={(e) => {
                setCode(e.target.value)
                setCopied(null)
              }}
            />
            <div className="buttons">
              <button onClick={() => file.current!.click()}>{t.shader.chooseFile}</button>
              <input
                ref={file}
                type="file"
                accept=".glsl,.frag,.fs,.fsh,.isf,.txt,.js,.html"
                hidden
                onChange={(e) => {
                  const [chosen] = e.target.files ?? []
                  e.target.value = ''
                  if (!chosen) return
                  setFileName(chosen.name)
                  void chosen.text().then(setCode)
                }}
              />
            </div>
          </li>
          <li>
            <h2>{t.shader.nameIt}</h2>
            <div className="buttons">
              <input aria-label={t.shader.nameIt} placeholder={finalName} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
              <button className="primary" disabled={!works || checking} onClick={save}>
                {shader ? t.shader.save : t.shader.add}
              </button>
            </div>
          </li>
        </ol>
        <section className="shader-result" aria-live="polite">
          <Preview shader={shown} />
          {checking ? (
            <p className="muted">{t.shader.checking}</p>
          ) : check === undefined ? (
            <p className="muted">{t.shader.waiting}</p>
          ) : check === null ? (
            <p className="problem">{t.shader.none}</p>
          ) : errors.length ? (
            <>
              <div className="problem" role="alert">
                <strong>{t.shader.broken}</strong>
                <ul>
                  {errors.map((e, i) => (
                    <li key={i}>{e.line ? t.shader.line(e.line, e.what) : e.what}</li>
                  ))}
                </ul>
              </div>
              <button
                className="wide primary"
                onClick={() => {
                  const list = errors.map((e) => (e.line ? `${t.shader.line(e.line, e.what)}\n    ${pasted[e.line - 1]?.trim() ?? ''}` : e.what))
                  void copy('errors', t.shader.repair(list.join('\n')))
                }}
              >
                {copied === 'errors' ? t.svg.copied : t.shader.copyErrors}
              </button>
            </>
          ) : check.rate < USABLE ? (
            <p className="problem" role="alert">{t.shader.tooSlow}</p>
          ) : (
            <>
              <p className="works">{t.shader.works}</p>
              <p className="muted">
                {check.source.params.length ? t.shader.controls(check.source.params.map(paramLabel)) : t.shader.noControls}
              </p>
              {check.rate < SMOOTH && <p className="warning">{t.shader.slow(Math.round(check.rate))}</p>}
              {check.source.wantsPicture && <p className="warning">{t.shader.wantsPicture}</p>}
              {check.source.hasPasses && <p className="warning">{t.shader.hasPasses}</p>}
            </>
          )}
          {problem && <p className="problem" role="alert">{problem}</p>}
        </section>
      </div>
    </dialog>
  )
}

/** The effect, running. */
function Preview({ shader }: { shader: Shader | null }): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(shader)
  latest.current = shader
  const isEmpty = !shader

  useEffect(() => {
    if (isEmpty) return
    const canvas = document.createElement('canvas')
    host.current!.append(canvas)
    const renderer = new SceneRenderer(canvas)
    let frame = 0
    const loop = (): void => {
      frame = requestAnimationFrame(loop)
      const shader = latest.current
      if (!shader) return
      const width = Math.round(host.current!.clientWidth * window.devicePixelRatio)
      const height = Math.round(host.current!.clientHeight * window.devicePixelRatio)
      renderer.setShaders({ [shader.id]: shader })
      renderer.drawTiles({ width, height }, [{ x: 0, y: 0, width, height, id: shader.id, content: ownContent(shader) }], performance.now() / 1000, '#000000')
    }
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      renderer.dispose()
      canvas.remove()
    }
  }, [isEmpty])

  return <div className="shader-preview" ref={host} />
}
