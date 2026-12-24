/**
 * Turns shader code from elsewhere into an effect of this app. It understands
 * the app's own form, which the request for an AI describes, and the three
 * forms most shaders come in: Shadertoy, plain GLSL with a `main`, also from
 * inside JavaScript, and ISF. No DOM, no WebGL.
 */

/** An effect that someone brought in as code. */
export interface Shader {
  id: string
  name: string
  /** As it was pasted. */
  code: string
  /** Numbers in the code that cannot be sliders, because the code needs them to stay as they are. */
  fixed: string[]
}

/** Something in the code that can be changed from the panel. */
export type Param = { key: string; label: string; uniform: string } & (
  | { type: 'number'; min: number; max: number; start: number; whole: boolean }
  | { type: 'switch'; start: boolean }
  | { type: 'color'; start: string; parts: 3 | 4 }
)

export type ParamValue = number | boolean | string

export interface ShaderSource {
  /** Defines `vec3 effect(vec2 uv, vec2 p, float t, float edge)`. */
  glsl: string
  params: Param[]
  name: string | null
  /** The color it is meant to start with. */
  color: string | null
  /** Whether it draws with the color from the panel. Otherwise it has colors of its own. */
  usesColor: boolean
  /** Whether it is made from the object's shape. */
  usesShape: boolean
  /** Whether it wants a picture to work on. It gets noise instead. */
  wantsPicture: boolean
  /** Whether it draws in several passes, which does not work here. */
  hasPasses: boolean
}

const COMMENTS = /\/\/[^\n]*|\/\*[\s\S]*?\*\//g
const PRECISION = '(?:(?:lowp|mediump|highp)\\s+)?'
const TYPES = 'void|float|u?int|bool|[biu]?vec[234]|mat[234](?:x[234])?'

/** Names the app's own part of the shader uses. */
const OURS = [
  'vUv', 'outColor', 'uMask', 'uPicture', 'uShape', 'uNoise', 'uFrame', 'uColor', 'uBox', 'uShapeBox', 'uMaskBox', 'uRelief', 'uGrow',
  'uFeather', 'uAspect', 'uPhotoToFrame', 'uReveal', 'uTime', 'uIntensity', 'uSize', 'uPictureAspect', 'uShift', 'uAcross', 'uTurn', 'uWipe',
  'uLeaving', 'uWholeFrame', 'uSeeThrough', 'uTint', 'uTiles', 'uRun', 'uDyed', 'uSpin', 'uRoom', 'uShade', 'turned', 'cover', 'normal', 'depth', 'hash', 'noise', 'fbm', 'shiftHue', 'inPicture', 'effect'
]
/** Words that older GLSL allowed as names. */
const TAKEN = [
  'sample', 'active', 'filter', 'input', 'output', 'common', 'partition', 'patch', 'resource', 'class', 'this', 'static', 'fixed', 'half',
  'long', 'short', 'public', 'template', 'inline', 'cast', 'using', 'smooth', 'flat', 'texture', 'union', 'enum', 'extern', 'external', 'interface'
]
/** Functions that older GLSL lacked, so that people wrote their own. */
const BUILT_IN = [
  'round', 'roundEven', 'trunc', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'inverse', 'transpose', 'determinant', 'outerProduct',
  'modf', 'isnan', 'isinf', 'texelFetch', 'textureLod', 'textureSize', 'textureGrad', 'fwidth', 'dFdx', 'dFdy'
]

const blank = (s: string): string => s.replace(/[^\n]/g, ' ')
const lines = (s: string): string => s.replace(/[^\n]/g, '')

/** Finds the shader in what was pasted, which may be a whole answer, a web page or a script. */
function extract(text: string): { code: string; line: number } | null {
  const draws = (s: string): boolean =>
    /\bvoid\s+mainImage\s*\(|\bvec3\s+effect\s*\(|\bvoid\s+main\s*\(/.test(s) && !/\bgl_Position\b/.test(s)
  const inside = (from: string, start: number, pattern: RegExp): { code: string; at: number }[] =>
    [...from.matchAll(pattern)].map((m) => ({ code: m[1], at: start + m.index + m[0].indexOf(m[1]) }))
  const blocks = [
    ...inside(text, 0, /```[^\n]*\n([\s\S]*?)(?:```|$)/g),
    ...inside(text, 0, /<script[^>]*>([\s\S]*?)<\/script>/gi)
  ]
  const around = blocks.length ? blocks : [{ code: text, at: 0 }]
  const quoted = around.flatMap((b) => inside(b.code, b.at, /`([^`]*)`/g))
  for (const some of [quoted, around, [{ code: text, at: 0 }]]) {
    const [best] = some.filter((b) => draws(b.code)).sort((a, b) => b.code.length - a.code.length)
    if (best) return { code: best.code, line: text.slice(0, best.at).split('\n').length }
  }
  return null
}

/** "u_ringCount" becomes "Ring count". */
export function labelOf(name: string): string {
  const words = name
    .replace(/^[ukci]_?(?=[A-Z_])|^[ukc]_/, '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/_+/g, ' ')
    .trim()
    .toLowerCase()
  return words ? words[0].toUpperCase() + words.slice(1) : name
}

const hex = (rgb: number[]): string =>
  '#' + rgb.slice(0, 3).map((v) => Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, '0')).join('')

/** A slider for a number, with room on both sides of where it starts. */
function numberParam(key: string, uniform: string, start: number, range: [number, number] | null, whole = false): Param {
  const [min, max] = range && range[0] < range[1] ? range : start > 0 ? [0, start * 2] : start < 0 ? [start * 2, 0] : [-1, 1]
  return { key, label: labelOf(key), uniform, type: 'number', min: Math.min(min, start), max: Math.max(max, start), start, whole }
}

const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?'

/** Reads a remark such as "1 to 20, default 8". */
function readNote(note: string): { range: [number, number] | null; start: number | null; color: string | null } {
  const range = new RegExp(`(${NUMBER})\\s*(?:to|\\.{2,3}|-|–|—|,|and|\\|)\\s*(${NUMBER})`, 'i').exec(note)
  const start = new RegExp(`(?:default|start|initial(?:ly)?|=)\\D{0,4}?(${NUMBER})`, 'i').exec(note)
  return {
    range: range && [Number(range[1]), Number(range[2])],
    start: start && Number(start[1]),
    color: /#[0-9a-f]{6}\b/i.exec(note)?.[0].toLowerCase() ?? null
  }
}

/** What JavaScript around the shader sets a uniform to. */
function setInScript(text: string, name: string): { start: number | null; color: string | null } {
  const value = new RegExp(`\\b${name}['"]?\\s*:\\s*\\{[^{}]*?\\bvalue\\s*:\\s*([^{}\\n]*)`).exec(text)?.[1] ?? ''
  const color = /(?:0x|#)([0-9a-f]{6})\b/i.exec(value)
  const number = new RegExp(`^${NUMBER}`).exec(value)
  return { start: number && Number(number[0]), color: color && `#${color[1].toLowerCase()}` }
}

interface IsfInput {
  NAME: string
  TYPE: string
  LABEL?: string
  MIN?: unknown
  MAX?: unknown
  DEFAULT?: unknown
  VALUES?: number[]
}

interface Isf {
  INPUTS?: IsfInput[]
  PASSES?: unknown[]
  DESCRIPTION?: string
}

/** ISF describes its controls in a comment at the top. */
function readIsf(code: string): Isf | null {
  const head = /^\s*\/\*\s*(\{[\s\S]*?\})\s*\*\//.exec(code)
  if (!head) return null
  try {
    const isf = JSON.parse(head[1]) as Isf
    return isf && (Array.isArray(isf.INPUTS) || /\b(RENDERSIZE|isf_FragNormCoord|TIME)\b/.test(code)) ? isf : null
  } catch {
    return null
  }
}

/** Finds the end of what starts with a bracket at `from`. */
function closing(code: string, from: number): number {
  let open = 0
  for (let i = from; i < code.length; i++) {
    if (code[i] === '(') open++
    else if (code[i] === ')' && --open === 0) return i
  }
  return -1
}

/**
 * Loops that go on for too long would freeze the whole Mac's picture, the
 * projector included, so together they get a limit. It costs no speed that
 * can be measured.
 */
function limitLoops(code: string): string {
  const STOP = ' if (++pm_loops > 20000) break; else '
  let out = ''
  let done = 0
  for (const m of code.matchAll(/\b(for|while|do)\b/g)) {
    let end = m.index + m[0].length
    if (m[1] !== 'do') {
      const start = code.indexOf('(', end)
      end = closing(code, start) + 1
      if (start < 0 || !end) continue
      if (m[1] === 'while' && /^\s*;/.test(code.slice(end))) continue
    }
    out += code.slice(done, end) + STOP
    done = end
  }
  return out + code.slice(done)
}

const isTime = (type: string, name: string): boolean =>
  type === 'float' && /^(u|i|f)?_?(global_?)?(time|seconds|elapsed(_?time)?)$/i.test(name)
const isSize = (type: string, name: string): boolean =>
  /^vec[234]$/.test(type) && /^(u|i)?_?(screen|canvas|view)?_?(resolution|res|viewport|size|dimensions)$/i.test(name)
const isMouse = (type: string, name: string): boolean => /^vec[234]$/.test(type) && /mouse|pointer|cursor/i.test(name)
const isColorName = (type: string, name: string): boolean => /^vec[34]$/.test(type) && /colou?r|tint|hue|^(u_?)?(col|rgb)/i.test(name)

/** Numbers that are no matter of taste. */
const isFixedNumber = (name: string, value: number): boolean =>
  /^(.*PI|TAU|E|PHI|.*EPS(ILON)?.*|.*DIST(ANCE)?|.*(FAR|NEAR)|INF.*|SQRT.*|DEG.*|RAD.*|.*GAMMA|.*PRECISION)$/i.test(name) ||
  [Math.PI, 2 * Math.PI, Math.PI / 2, Math.E, 1.618034, 0.618034, 1.732051, 1.414214].some((k) => Math.abs(value - k) < 1e-3)

/** Height in pixels that shaders written for a screen are told they have. */
const SCREEN = 720
const MAX_NUMBERS = 8

/** Null when there is no shader in the text. */
export function readShader(text: string, fixed: string[] = []): ShaderSource | null {
  const found = extract(text)
  if (!found) return null
  const original = found.code
  const isf = readIsf(original)
  let code = original.replace(COMMENTS, blank)
  const takes = /\bvec3\s+effect\s*\(([^)]*)\)/.exec(code)?.[1].split(',').length ?? 0
  const form = takes === 4 ? 'own' : /\bvoid\s+mainImage\s*\(/.test(code) ? 'toy' : /\bvoid\s+main\s*\(/.test(code) ? 'main' : 'own'
  const remarks = original.split('\n').map((l) => /\/\/(.*)/.exec(l)?.[1] ?? '')
  /** The remark on the line where `at` falls. The code keeps its lines while it is changed. */
  const noteAt = (at: number): string => remarks[code.slice(0, at).split('\n').length - 1]

  code = code
    .replace(/^[ \t]*#[ \t]*(version|extension)[^\n]*/gm, blank)
    .replace(/\bprecision\s+\w+\s+\w+\s*;/g, blank)
    .replace(/\blayout\s*\([^)]*\)/g, blank)

  // ---- Names ----

  const names = new Map<string, string>()
  const has = (name: string): boolean => new RegExp(`\\b${name}\\b`).test(code)
  const isDeclared = (name: string): boolean =>
    new RegExp(`\\b(?:${TYPES})\\s+${name}\\b|#[ \\t]*define[ \\t]+${name}\\b`).test(code)
  for (const name of OURS)
    // Code in the app's own form may use what the app offers, or bring its own.
    if (form === 'own' && name !== 'effect' ? isDeclared(name) && !new RegExp(`\\buniform\\s+${PRECISION}\\w+\\s+${name}\\b`).test(code) : has(name))
      names.set(name, `${name}_own`)
  for (const name of TAKEN) if (new RegExp(`\\b(?:${TYPES})\\s+${name}\\b(?!\\s*\\()`).test(code) || (name !== 'texture' && has(name))) names.set(name, `${name}_own`)
  for (const name of BUILT_IN) if (new RegExp(`\\b(?:${TYPES})\\s+${name}\\s*\\(`).test(code)) names.set(name, `${name}_own`)
  for (const [old, name] of [['texture2D', 'texture'], ['texture2DLod', 'textureLod'], ['texture2DLodEXT', 'textureLod']]) names.set(old, name)
  // Declaring a variable called `texture` must not rename the function of older code.
  names.set('gl_FragCoord', 'pm_coord')
  names.set('gl_FragColor', 'pm_out')
  names.set('main', 'pm_main')
  const renamed = (name: string): string => names.get(name) ?? name

  const params: Param[] = []
  /** Global variables the code expects, and how they are filled before it runs. */
  const globals: string[] = []
  const setup: string[] = []
  let wantsPicture = false
  const give = (type: string, name: string, value: string): void => {
    globals.push(`${type} ${renamed(name)};`)
    setup.push(`${renamed(name)} = ${value};`)
  }
  const sized = (type: string): string => (type === 'vec2' ? 'pm_res' : type === 'vec3' ? 'vec3(pm_res, 1.0)' : 'vec4(pm_res, 1.0 / pm_res)')
  const picture = (name: string): void => {
    names.set(name, 'uNoise')
    wantsPicture = true
  }

  // ---- What it is told from outside ----

  const usesColor = form === 'own' && has('uColor') && !names.has('uColor')
  const usesShape = form === 'own' && ['normal', 'depth'].some((n) => has(n) && !names.has(n))

  code = code.replace(new RegExp(`\\buniform\\s+${PRECISION}(\\w+)\\s+([^;{]+);`, 'g'), (all, type: string, list: string, at: number) => {
    const remark = noteAt(at + all.length)
    const note = readNote(remark)
    const kept: string[] = []
    for (const one of list.split(',')) {
      const [, name, value] = /^\s*(\w+)\s*(?:\[[^\]]*\])?\s*(?:=\s*([\s\S]*))?$/.exec(one) ?? []
      if (!name) continue
      if (form === 'own' && OURS.includes(name)) continue
      const uniform = renamed(name)
      const script = setInScript(text, name)
      const start = note.start ?? (value && Number.isFinite(Number(value)) ? Number(value) : script.start)
      if (type.startsWith('sampler')) picture(name)
      else if (isTime(type, name)) give(type, name, 'pm_t')
      else if (isSize(type, name)) give(type, name, sized(type))
      else if (isMouse(type, name)) give(type, name, `${type}(0.0)`)
      else if (type === 'int' && /frame/i.test(name)) give(type, name, 'int(pm_t * 60.0)')
      else if (type === 'float' && /frame|delta/i.test(name)) give(type, name, /delta/i.test(name) ? '1.0 / 60.0' : 'pm_t * 60.0')
      else if (type === 'float') {
        const middle = note.range ? (note.range[0] + note.range[1]) / 2 : 1
        params.push(numberParam(name, uniform, start ?? middle, note.range))
        kept.push(`uniform float ${uniform};`)
      } else if (type === 'int') {
        params.push(numberParam(name, uniform, start ?? note.range?.[0] ?? 3, note.range ?? (start === null ? [0, 10] : null), true))
        kept.push(`uniform int ${uniform};`)
      } else if (type === 'bool') {
        params.push({ key: name, label: labelOf(name), uniform, type: 'switch', start: /\b(true|on)\b/i.test(remark) })
        kept.push(`uniform bool ${uniform};`)
      } else if (isColorName(type, name) || (type === 'vec3' && note.color)) {
        const parts = type === 'vec4' ? 4 : 3
        params.push({ key: name, label: labelOf(name), uniform, type: 'color', start: note.color ?? script.color ?? '#ffffff', parts })
        kept.push(`uniform ${type} ${uniform};`)
      } else give(type, name, type.startsWith('mat') ? `${type}(1.0)` : type.includes('vec') ? `${type}(0.5)` : `${type}(0)`)
    }
    return kept.join(' ') + lines(all)
  })

  if (isf) {
    for (const input of isf.INPUTS ?? []) {
      const { NAME: name, TYPE: type, LABEL: label, DEFAULT: start, MIN: min, MAX: max, VALUES: values = [] } = input
      const uniform = renamed(name)
      const range: [number, number] | null = typeof min === 'number' && typeof max === 'number' ? [min, max] : null
      const named = <P extends Param>(p: P): P => (label ? { ...p, label } : p)
      if (type === 'float') {
        params.push(named(numberParam(name, uniform, typeof start === 'number' ? start : ((range?.[0] ?? 0) + (range?.[1] ?? 1)) / 2, range ?? [0, 1])))
        globals.push(`uniform float ${uniform};`)
      } else if (type === 'long') {
        params.push(named(numberParam(name, uniform, Number(start ?? values[0] ?? 0), range ?? [Math.min(0, ...values), Math.max(1, ...values)], true)))
        globals.push(`uniform int ${uniform};`)
      } else if (type === 'bool' || type === 'event') {
        params.push(named({ key: name, label: labelOf(name), uniform, type: 'switch', start: !!start }))
        globals.push(`uniform bool ${uniform};`)
      } else if (type === 'color') {
        const color = Array.isArray(start) ? hex(start as number[]) : '#ffffff'
        params.push(named({ key: name, label: labelOf(name), uniform, type: 'color', start: color, parts: 4 }))
        globals.push(`uniform vec4 ${uniform};`)
      } else if (type === 'point2D') {
        const [x, y] = Array.isArray(start) ? (start as number[]).map(Number) : [0.5, 0.5]
        give('vec2', name, `vec2(${x.toFixed(4)}, ${y.toFixed(4)})`)
      } else if (type === 'image' || type.startsWith('audio')) picture(name)
    }
    give('float', 'TIME', 'pm_t')
    give('float', 'TIMEDELTA', '1.0 / 60.0')
    give('int', 'FRAMEINDEX', 'int(pm_t * 60.0)')
    give('int', 'PASSINDEX', '0')
    give('vec2', 'RENDERSIZE', 'pm_res')
    give('vec4', 'DATE', 'vec4(2026.0, 1.0, 1.0, pm_t)')
    for (const name of ['isf_FragNormCoord', 'vv_FragNormCoord']) give('vec2', name, 'pm_coord.xy / pm_res')
    give('vec2', 'isf_FragCoord', 'pm_coord.xy')
  }
  if (form === 'toy') {
    const offered: [string, string, string][] = [
      ['float', 'iTime', 'pm_t'], ['float', 'iGlobalTime', 'pm_t'], ['vec3', 'iResolution', 'vec3(pm_res, 1.0)'], ['vec4', 'iMouse', 'vec4(0.0)'],
      ['int', 'iFrame', 'int(pm_t * 60.0)'], ['float', 'iTimeDelta', '1.0 / 60.0'], ['float', 'iFrameRate', '60.0'],
      ['vec4', 'iDate', 'vec4(2026.0, 1.0, 1.0, pm_t)'], ['float', 'iSampleRate', '44100.0']
    ]
    for (const [type, name, value] of offered) if (has(name) && !isDeclared(name) && !globals.some((g) => g.endsWith(` ${name};`))) give(type, name, value)
    for (let i = 0; i < 4; i++) if (has(`iChannel${i}`)) picture(`iChannel${i}`)
    if (has('iChannelResolution')) globals.push('const vec3 iChannelResolution[4] = vec3[4](vec3(256.0, 256.0, 1.0), vec3(256.0, 256.0, 1.0), vec3(256.0, 256.0, 1.0), vec3(256.0, 256.0, 1.0));')
    if (has('iChannelTime')) globals.push('const float iChannelTime[4] = float[4](0.0, 0.0, 0.0, 0.0);')
  }

  // ---- What the vertex shader would have passed on, and where the color goes ----

  let output = 'pm_out'
  code = code.replace(new RegExp(`(?<=^|[;}\\n])[ \\t]*(?:(?:flat|smooth|centroid)\\s+)?(varying|in|out)\\s+${PRECISION}(\\w+)\\s+([\\w\\s,]+);`, 'g'), (all, way: string, type: string, list: string) => {
    for (const name of list.split(',').map((n) => n.trim())) {
      if (way === 'out') {
        output = renamed(name)
        globals.push(`${type} ${output};`)
      } else
        give(type, name, type === 'vec2' ? 'pm_coord.xy / pm_res' : type !== 'vec3' ? `${type}(0.0)` : /normal/i.test(name) ? 'normal' : 'vec3(pm_p * 2.0, 0.0)')
    }
    return lines(all)
  })

  // ---- Numbers that would make good sliders ----

  if (!params.length) {
    const depthAt = (at: number): number => [...code.slice(0, at)].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0)
    const literal = '\\(?\\s*([-+]?(?:\\d+\\.\\d*|\\.\\d+))f?\\s*\\)?'
    for (const pattern of [`^([ \\t]*)#[ \\t]*define[ \\t]+(\\w+)[ \\t]+${literal}[ \\t]*$`, `^([ \\t]*)(?:const\\s+)?${PRECISION}float\\s+(\\w+)\\s*=\\s*${literal}\\s*;`])
      code = code.replace(new RegExp(pattern, 'gm'), (all, indent: string, name: string, value: string, at: number) => {
        if (params.length >= MAX_NUMBERS || fixed.includes(name) || depthAt(at) || isFixedNumber(name, Number(value))) return all
        const { range } = readNote(noteAt(at + all.length))
        params.push(numberParam(name, renamed(name), Number(value), range))
        return `${indent}uniform float ${renamed(name)};${lines(all)}`
      })
  }

  code = limitLoops(code).replace(/\b[A-Za-z_]\w*\b/g, (name) => names.get(name) ?? name)

  const picturing = isf
    ? `#define IMG_NORM_PIXEL(i, c) texture(uNoise, c)
#define IMG_THIS_PIXEL(i) texture(uNoise, isf_FragNormCoord)
#define IMG_THIS_NORM_PIXEL(i) texture(uNoise, isf_FragNormCoord)
#define IMG_PIXEL(i, c) texture(uNoise, (c) / RENDERSIZE)
#define IMG_SIZE(i) vec2(256.0)`
    : ''
  const head = `int pm_loops = 0;
vec4 pm_coord = vec4(0.0), pm_out = vec4(0.0, 0.0, 0.0, 1.0);
${globals.join('\n')}
${picturing}
#line ${found.line} 1
`
  // Only names that nobody else would pick: the code above may have macros of any name.
  const run = {
    own: `return effect_own(${['pm_uv', 'pm_p', 'pm_t', 'pm_edge'].slice(0, takes).join(', ')});`,
    toy: 'mainImage(pm_out, pm_coord.xy);\n  return pm_out.rgb;',
    main: `${output} = vec4(0.0, 0.0, 0.0, 1.0);\n  pm_main();\n  return ${output}.rgb * clamp(${output}.a, 0.0, 1.0);`
  }[form]
  const tail = `
#line 1 2
vec3 effect(vec2 pm_uv, vec2 pm_p, float pm_t, float pm_edge) {
  vec2 pm_res = vec2(uAspect, 1.0) * ${SCREEN}.0;
  pm_coord = vec4(pm_p * ${SCREEN}.0 + pm_res * 0.5, 0.5, 1.0);
  ${setup.join('\n  ')}
  ${run}
}`
  return {
    glsl: head + code + tail,
    params,
    name:
      /^[ \t]*(?:\/\/|\/?\*)[ \t]*(?:name|title)[ \t]*:[ \t]*(\S[^\n]{0,60}?)[ \t]*(?:\*\/)?$/im.exec(original)?.[1] ??
      /^[ \t]*\/\/[ \t]*["'“]([^"'”\n]{2,40})["'”]/m.exec(original)?.[1] ??
      (isf?.DESCRIPTION && isf.DESCRIPTION.length <= 40 ? isf.DESCRIPTION : null),
    color: /^[ \t]*\/\/[ \t]*colou?r[ \t]*:[ \t]*(#[0-9a-f]{6})\b/im.exec(original)?.[1].toLowerCase() ?? null,
    usesColor,
    usesShape,
    wantsPicture,
    hasPasses: (isf?.PASSES?.length ?? 0) > 1
  }
}

const known = new Map<string, ShaderSource | null>()

/** The same, remembered. */
export function sourceOf({ code, fixed }: Pick<Shader, 'code' | 'fixed'>): ShaderSource | null {
  const key = JSON.stringify([code, fixed])
  let source = known.get(key)
  if (source === undefined) {
    source = readShader(code, fixed)
    if (known.size > 200) known.clear()
    known.set(key, source)
  }
  return source
}

export const MAX_CODE = 200_000

/** Checks a shader read from a file. */
export function isShader(v: unknown): v is Shader {
  const s = v as Shader
  return (
    !!s && [s.id, s.name, s.code].every((x) => typeof x === 'string') && s.code.length <= MAX_CODE &&
    Array.isArray(s.fixed) && s.fixed.every((f) => typeof f === 'string')
  )
}

/** A line of the code and what is wrong with it. */
export interface ShaderError {
  /** Counted in what was pasted. Null when the fault is not in one line. */
  line: number | null
  what: string
}

/** Reads the graphics driver's report. */
export function readErrors(log: string): ShaderError[] {
  const found = [...log.matchAll(/ERROR:\s*(\d+):(\d+):\s*([^\n\0]*)/g)].map(([, source, line, what]) => ({
    line: source === '1' ? Number(line) : null,
    // Names were changed where they would clash.
    what: what.replace(/(\w+)_own\b/g, '$1').trim()
  }))
  return found.length ? found : [{ line: null, what: log.replace(/\0/g, '').trim().split('\n')[0] }]
}
