import { areaInBox, boardsIn, maskedArea, wholeArea } from '../../../shared/board'
import type { Area, Board } from '../../../shared/board'
import { isGame, isPicture, isSurfaceEffect, reliefOf, runsOf, turnOf } from '../../../shared/content'
import type { Content, EffectId, Picture as PictureContent, TextContent } from '../../../shared/content'
import { adjugate, quadAspect, rectQuad, unitToQuad } from '../../../shared/geometry'
import type { Mat3, Quad } from '../../../shared/geometry'
import { shownBox } from '../../../shared/mask'
import type { DistanceField } from '../../../shared/mask'
import { direction, gameBox, pictureBox, textBox, textRoom, turnedRoom } from '../../../shared/place'
import type { Box } from '../../../shared/place'
import { SINK, sampleRelief } from '../../../shared/relief'
import type { Relief } from '../../../shared/relief'
import { readErrors, sourceOf } from '../../../shared/shader'
import type { Param, ParamValue, Shader, ShaderError } from '../../../shared/shader'
import type { Size, Surface } from '../../../shared/surface'
import { warper } from '../../../shared/surface'
import { EFFECT_SOURCE } from './effects'
import { CELLS, GAME_SOURCE, GAME_TOOLS } from './games'
import { VideoPool, drawText, layoutText } from './media'
import type { TextLayout } from './media'

/** Shows an item inside a mask. */
export interface ContentDraw {
  kind: 'content'
  maskId: string
  itemId: string
  surface: Surface
  grow: number
  feather: number
  /** Where the content's own corners sit in the photo. */
  frame: Quad
  content: Content
  /** Seconds since the item came on. */
  local: number
  /** Lets lower layers show through the dark parts of an effect. */
  seeThrough: boolean
  /** How brightly the music lights it, 0..1. */
  light: number
}

/** One item taking over from another in the same layer. */
export interface BlendDraw {
  kind: 'blend'
  from: ContentDraw
  to: ContentDraw
  /** 0..1 */
  reveal: number
  wipe: boolean
}

export type DrawItem =
  | { kind: 'photo'; surface: Surface; opacity: number }
  | {
      kind: 'mask'
      id: string
      surface: Surface
      color: string
      grow: number
      feather: number
      /** 0..1 */
      fill: number
      /** How brightly the music lights it, 0..1. All of it unless said otherwise. */
      light?: number
      /** Line width in canvas pixels, 0 for none. */
      outline: number
    }
  | ContentDraw
  | BlendDraw

const VERTEX = `#version 300 es
in vec2 aUv;
in vec3 aPos;
out vec2 vUv;
void main() {
  vUv = aUv;
  // aPos.z is the homography's w: the GPU then does perspective-correct
  // interpolation and clips whatever falls behind the horizon.
  gl_Position = vec4(2.0 * aPos.x - aPos.z, aPos.z - 2.0 * aPos.y, 0.0, aPos.z);
}`

const GUIDES = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uMask;
uniform vec4 uMaskBox;
uniform bool uIsPhoto;
uniform vec3 uColor;
uniform float uOpacity, uGrow, uFeather, uOutline;
void main() {
  vec4 texel = texture(uMask, (vUv - uMaskBox.xy) / uMaskBox.zw);
  if (uIsPhoto) {
    outColor = vec4(texel.rgb * uOpacity, uOpacity);
    return;
  }
  float d = texel.r - uGrow;
  float px = max(fwidth(texel.r), 1e-4);
  float soft = max(uFeather * 0.5, px * 0.5);
  float a = (1.0 - smoothstep(-soft, soft, d)) * uOpacity;
  if (uOutline > 0.0) {
    float w = uOutline * 0.5;
    a = max(a, 1.0 - smoothstep(w - 0.5, w + 0.5, abs(d) / px));
  }
  outColor = vec4(uColor * a, a);
}`

/**
 * `skip` saves work outside the mask. Pictures must not: it upsets their
 * mipmaps along the edge. `bends` lets what is drawn follow the surface: its
 * pattern sinks into hollows and rises over bumps. The effect comes last,
 * because pasted code may have macros that would garble what follows.
 */
const contentShader = (effect: string, skip: boolean, bends: boolean): string => `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uMask, uPicture, uShape, uNoise;
uniform mat3 uFrame;
uniform vec3 uColor;
uniform vec4 uBox, uShapeBox, uMaskBox;
uniform float uRelief, uGrow, uFeather, uAspect, uPhotoToFrame, uReveal, uTime, uIntensity, uSize;
uniform float uPictureAspect, uShift, uShade, uLight;
uniform float uTiles;
uniform vec2 uTurn, uSpin, uAt, uRoom, uRun;
uniform bool uBoxed, uWipe, uLeaving, uWholeFrame, uSeeThrough, uTint, uAcross, uDyed;

// How much of what lies below is hidden. Colors are premultiplied by it.
float cover = 1.0;
// The object's shape at this spot: which way it faces (x right, y up, z out), and how near it is. Turns with the effect.
vec3 normal = vec3(0.0, 0.0, 1.0);
float depth = 0.5;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, part = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += part * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    part *= 0.5;
  }
  return sum;
}
// Turns a color around the grey axis; 1.0 is a full turn.
vec3 shiftHue(vec3 c, float turn) {
  float a = turn * 6.2831853, s = sin(a), k = cos(a);
  vec3 axis = vec3(0.57735);
  return max(c * k + cross(axis, c) * s + axis * dot(axis, c) * (1.0 - k), 0.0);
}
// Where this spot falls in a picture that may be turned, 0 to 1 on both axes.
vec2 inPicture(vec2 uv) {
  vec2 d = (uv - uBox.xy) * vec2(uAspect, 1.0);
  return vec2(dot(d, uTurn), dot(d, vec2(-uTurn.y, uTurn.x))) / (uBox.zw * vec2(uAspect, 1.0)) + 0.5;
}
// A direction as a turned effect sees it, with y down.
vec2 turned(vec2 d) { return vec2(dot(d, uSpin), dot(d, vec2(-uSpin.y, uSpin.x))); }
vec3 effect(vec2 uv, vec2 p, float t, float edge);

void main() {
  vec4 shape = texture(uShape, (vUv - uShapeBox.xy) / uShapeBox.zw);
  vec2 at = vUv;
${bends ? `  at += vec2(${SINK}) * shape.w * sqrt(uRelief * 0.5) / vec2(textureSize(uShape, 0)) * uShapeBox.zw;` : ''}
  vec3 q = uFrame * vec3(at, 1.0);
  vec2 uv = q.xy / q.z;
  float a = 1.0;
  float edge;
  if (uWholeFrame) {
    vec2 side = min(uv, 1.0 - uv) * vec2(uAspect, 1.0);
    edge = min(side.x, side.y);
  } else {
    float raw = texture(uMask, (vUv - uMaskBox.xy) / uMaskBox.zw).r;
    float soft = max(uFeather * 0.5, max(fwidth(raw), 1e-4) * 0.5);
    a = 1.0 - smoothstep(-soft, soft, raw - uGrow);
    edge = (uGrow - raw) * uPhotoToFrame;
  }
  float front = uReveal * 1.08;
  float arrived = uWipe ? 1.0 - smoothstep(front - 0.08, front, uv.x) : uReveal;
  a *= uLeaving ? 1.0 - arrived : arrived;
  vec2 d = turned((uv - uAt) * vec2(uAspect, 1.0));
  vec2 s = d / uRoom + 0.5, soft1 = max(fwidth(s), 1e-6);
${skip ? '  if (a <= 0.0) discard;' : ''}
  vec2 p = d * vec2(1.0, -1.0) / uSize;
  vec2 lean = turned(shape.xy * vec2(1.0, -1.0)) * vec2(1.0, -1.0);
  normal = normalize(vec3(lean * uRelief, sqrt(max(1.0 - dot(shape.xy, shape.xy), 0.0)) + 1e-4));
  depth = shape.z;
  vec3 color = effect(s, p, uTime, edge);
  if (any(isnan(color)) || any(isinf(color))) color = vec3(0.0);
  if (uBoxed) {
    vec2 inside = clamp(1.0 + min(s, 1.0 - s) / soft1, 0.0, 1.0);
    cover = inside.x * inside.y;
    color *= cover;
  }
  if (uTint) {
    float lit = clamp(max(color.r, max(color.g, color.b)), 0.0, 1.0);
    color = mix(uColor * lit, vec3(1.0), pow(lit, 5.0) * 0.45);
  }
  color = clamp(color * uIntensity, 0.0, 1.0) * uLight;
  if (uSeeThrough) cover = max(color.r, max(color.g, color.b));
  outColor = vec4(color, cover) * a;
}
${effect}`

const wrapped = (body: string): string => `vec3 effect(vec2 uv, vec2 p, float t, float edge) {${body}
}`

const SOLID = 'return uColor;'

const PICTURE = `
  // Its edges stay where they are, so that it goes on covering the mask. What bends in from beyond them is mirrored,
  // or the next tile. The texture's wrapping sees to that.
  vec3 q = uFrame * vec3(vUv, 1.0);
  vec2 s = inPicture(q.xy / q.z);
  vec4 c = texture(uPicture, inPicture(uv) * uTiles + uRun);
  if (uDyed) c.rgb = uColor * dot(c.rgb, vec3(0.299, 0.587, 0.114));
  vec2 inside = clamp(1.0 + min(s, 1.0 - s) / max(fwidth(s), 1e-6), 0.0, 1.0);
  c *= inside.x * inside.y;
  // Lit from the top left. What faces straight ahead keeps its brightness.
  vec2 way = texture(uShape, (vUv - uShapeBox.xy) / uShapeBox.zw).xy;
  float lit = max(dot(vec3(way, sqrt(max(1.0 - dot(way, way), 0.0))), vec3(-0.6, 0.75, 1.0)), 0.0);
  c.rgb = min(c.rgb * mix(1.0, lit, uShade), c.a);
  cover = c.a;
  return c.rgb;`

const STRIP = `
  vec2 s = inPicture(uv);
  float k = uBox.z * uAspect / (uBox.w * uPictureAspect);
  vec4 c = texture(uPicture, uAcross ? vec2(s.x, s.y / k + uShift) : vec2(s.x * k + uShift, s.y));
  vec2 inside = clamp(1.0 + min(s, 1.0 - s) / max(fwidth(s), 1e-6), 0.0, 1.0);
  c *= uAcross ? inside.x : inside.y;
  cover = c.a;
  return c.rgb;`

const COPY = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uMask;
void main() { outColor = texture(uMask, vec2(vUv.x, 1.0 - vUv.y)); }`

const STEPS = 48

/** How far one item has taken over from another. */
interface Mix {
  reveal: number
  wipe: boolean
  leaving: boolean
}

const WHOLLY: Mix = { reveal: 1, wipe: false, leaving: false }

const UNIT = rectQuad(0, 0, 1, 1)

const WHOLE: Surface = { src: UNIT, dst: UNIT, grid: 0, offsets: [], touched: true }

function parseColor(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

interface Program {
  handle: WebGLProgram
  at: (name: string) => WebGLUniformLocation | null
}

/** A program on its way: the driver may still be working on it. */
interface Building {
  handle: WebGLProgram
  parts: WebGLShader[]
}

interface OwnProgram {
  source: Shader
  params: Param[]
  building: Building | null
  /** Null until it is built, and when it cannot be. */
  program: Program | null
  errors: ShaderError[]
}

/** What has added up so far. Pictures count in two directions. */
interface Clock {
  value: number
  across: number
  last: number
}

interface Picture {
  texture: WebGLTexture
  aspect: number
}

/** A mask and how far its edge is grown. */
interface Grown {
  field: DistanceField
  grow: number
}

interface Laid {
  boards: Board[]
  texture: WebGLTexture
}

/** Tells apart masks that change, without looking at all their pixels. */
const numbers = new WeakMap<DistanceField, number>()
let fieldCount = 0
function numberOf(field: DistanceField): number {
  if (!numbers.has(field)) numbers.set(field, ++fieldCount)
  return numbers.get(field)!
}

/** Masks with the same item in the same frame show it together. */
const togetherKey = ({ itemId, frame }: Pick<ContentDraw, 'itemId' | 'frame'>): string => [itemId, ...frame.flatMap((p) => [p.x, p.y])].join()

interface Text {
  texture: WebGLTexture
  layout: TextLayout
}

export class SceneRenderer {
  private gl: WebGL2RenderingContext
  private programs = new Map<string, Program>()
  private own = new Map<string, OwnProgram>()
  private noise: WebGLTexture | null = null
  private positions: WebGLBuffer
  private photo: { source: ImageBitmap; texture: WebGLTexture } | null = null
  private masks = new Map<string, { source: DistanceField; texture: WebGLTexture }>()
  private reliefs = new Map<string, { source: Relief; texture: WebGLTexture }>()
  private sample: { source: Relief; texture: WebGLTexture } | null = null
  private images = new Map<string, Picture & { source: ImageBitmap }>()
  private texts = new Map<string, Text>()
  private videos = new Map<string, Picture & { shown: number }>()
  /** Effect time adds up frame by frame, so moving the Speed slider never makes it jump. */
  private clocks = new Map<string, Clock>()
  /** Where games are played, kept for as long as nothing about it changes. */
  private areas = new Map<string, Area>()
  private laid = new Map<string, Laid>()
  private usedBoards = new Set<string>()
  private mesh: Surface | null = null
  /** Where two items are mixed before they go on top of what is already drawn. */
  private mixer: { frame: WebGLFramebuffer; texture: WebGLTexture; size: Size } | null = null
  private blank: WebGLTexture
  /** Stands in until a mask's shape has been read. */
  private flat: WebGLTexture
  readonly pool = new VideoPool()

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true })
    if (!gl) throw new Error('WebGL2 is not available')
    this.gl = gl
    const uv: number[] = []
    const index: number[] = []
    for (let y = 0; y <= STEPS; y++)
      for (let x = 0; x <= STEPS; x++) {
        uv.push(x / STEPS, y / STEPS)
        if (x < STEPS && y < STEPS) {
          const i = y * (STEPS + 1) + x
          index.push(i, i + 1, i + STEPS + 1, i + 1, i + STEPS + 2, i + STEPS + 1)
        }
      }
    const attribute = (location: number, size: number, data: Float32Array | null): WebGLBuffer => {
      const buffer = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0)
      return buffer
    }
    attribute(0, 2, new Float32Array(uv))
    this.positions = attribute(1, 3, null)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.blank = this.texture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    this.flat = this.reliefTexture(1, 1, new Float32Array([0, 0, 0.5, 0]))
  }

  private build(fragment: string): Building {
    const { gl } = this
    const handle = gl.createProgram()
    const parts = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]].map(([type, text]) => {
      const shader = gl.createShader(type as number)!
      gl.shaderSource(shader, text as string)
      gl.compileShader(shader)
      gl.attachShader(handle, shader)
      return shader
    })
    gl.bindAttribLocation(handle, 0, 'aUv')
    gl.bindAttribLocation(handle, 1, 'aPos')
    gl.linkProgram(handle)
    return { handle, parts }
  }

  private finish({ handle, parts }: Building): Program {
    const { gl } = this
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = parts.map((p) => gl.getShaderInfoLog(p) ?? '').find(Boolean) ?? gl.getProgramInfoLog(handle) ?? ''
      gl.deleteProgram(handle)
      throw new Error(log)
    }
    for (const p of parts) gl.deleteShader(p)
    const locations = new Map<string, WebGLUniformLocation | null>()
    const at = (uniform: string): WebGLUniformLocation | null => {
      if (!locations.has(uniform)) locations.set(uniform, gl.getUniformLocation(handle, uniform))
      return locations.get(uniform)!
    }
    gl.useProgram(handle)
    for (const [i, name] of ['uMask', 'uPicture', 'uShape', 'uNoise', 'uWalks'].entries()) gl.uniform1i(at(name), i)
    return { handle, at }
  }

  /** Compiled the first time it is needed. */
  private use(name: 'guides' | 'copy' | 'solid' | 'picture' | 'strip' | EffectId): Program {
    let program = this.programs.get(name)
    if (!program) {
      const source =
        name === 'guides'
          ? GUIDES
          : name === 'copy'
          ? COPY
          : contentShader(
              (name in GAME_SOURCE ? GAME_TOOLS : '') + wrapped(name === 'solid' ? SOLID : name === 'picture' ? PICTURE : name === 'strip' ? STRIP : EFFECT_SOURCE[name]),
              name !== 'picture' && name !== 'strip',
              name === 'picture' || (name in EFFECT_SOURCE && !isSurfaceEffect(name as EffectId))
            )
      program = this.finish(this.build(source))
      this.programs.set(name, program)
    }
    this.gl.useProgram(program.handle)
    return program
  }

  /** Starts building pasted shaders right away, so that they are ready by the time they show. */
  setShaders(shaders: Record<string, Shader>): void {
    const same = (a: Shader, b?: Shader): boolean => !!b && a.code === b.code && a.fixed.join() === b.fixed.join()
    for (const [id, old] of this.own)
      if (!same(old.source, shaders[id])) {
        this.gl.deleteProgram(old.program?.handle ?? old.building?.handle ?? null)
        this.own.delete(id)
      }
    for (const [id, source] of Object.entries(shaders)) {
      if (this.own.has(id)) continue
      const read = sourceOf(source)
      const building = read && this.build(contentShader(read.glsl, true, !read.usesShape))
      this.own.set(id, { source, params: read?.params ?? [], building, program: null, errors: [] })
    }
  }

  /** What is wrong with a pasted shader. Null while it is still being built. */
  faults(id: string): ShaderError[] | null {
    const own = this.own.get(id)
    if (!own) return []
    const { building } = own
    if (!building) return own.errors
    const { gl } = this
    const parallel = gl.getExtension('KHR_parallel_shader_compile')
    if (parallel && !gl.isContextLost() && !gl.getProgramParameter(building.handle, parallel.COMPLETION_STATUS_KHR)) return null
    own.building = null
    try {
      own.program = this.finish(building)
    } catch (e) {
      own.errors = readErrors((e as Error).message)
    }
    return own.errors
  }

  /** Draws once and says how long that took, in milliseconds. */
  time(draw: () => void): number {
    const { gl } = this
    const pixel = new Uint8Array(4)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    const before = performance.now()
    draw()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    return performance.now() - before
  }

  get isLost(): boolean {
    return this.gl.isContextLost()
  }

  /** Random dots, for shaders that expect a picture to read from. */
  private noiseTexture(): WebGLTexture {
    if (this.noise) return this.noise
    const { gl } = this
    let seed = 1
    const data = Uint8Array.from({ length: 256 * 256 * 4 }, () => (seed = (seed * 48271) % 2147483647) >> 8)
    this.noise = this.texture(gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    return this.noise
  }

  private texture(wrap: number = this.gl.CLAMP_TO_EDGE): WebGLTexture {
    const gl = this.gl
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }

  private reliefTexture(width: number, height: number, data: Float32Array): WebGLTexture {
    const { gl } = this
    const texture = this.texture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data)
    return texture
  }

  private upload(source: TexImageSource, mipmaps: boolean): void {
    const { gl } = this
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
  }

  setPhoto(source: ImageBitmap | null): void {
    if (this.photo?.source === (source ?? undefined)) return
    if (this.photo) this.gl.deleteTexture(this.photo.texture)
    this.photo = null
    if (!source) return
    const texture = this.texture()
    this.upload(source, false)
    this.photo = { source, texture }
  }

  setMasks(fields: Map<string, DistanceField>): void {
    const { gl } = this
    for (const [id, old] of this.masks)
      if (fields.get(id) !== old.source) {
        gl.deleteTexture(old.texture)
        this.masks.delete(id)
      }
    for (const [id, source] of fields) {
      if (this.masks.has(id)) continue
      const texture = this.texture()
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, source.width, source.height, 0, gl.RED, gl.FLOAT, source.data)
      this.masks.set(id, { source, texture })
    }
  }

  /** Says which part of the photo the mask's texture covers. Beyond it the texture repeats its border, which is far outside. */
  private maskBox(at: Program['at'], photo: Size, field?: DistanceField): void {
    const { x, y, width, height } = field ?? { x: 0, y: 0, ...photo }
    this.gl.uniform4f(at('uMaskBox'), x / photo.width, y / photo.height, width / photo.width, height / photo.height)
  }

  setReliefs(reliefs: Map<string, Relief>): void {
    for (const [id, old] of this.reliefs)
      if (reliefs.get(id) !== old.source) {
        this.gl.deleteTexture(old.texture)
        this.reliefs.delete(id)
      }
    for (const [id, source] of reliefs)
      if (!this.reliefs.has(id))
        this.reliefs.set(id, { source, texture: this.reliefTexture(source.width, source.height, source.data) })
  }

  setImages(images: Map<string, ImageBitmap>): void {
    for (const [id, old] of this.images)
      if (images.get(id) !== old.source) {
        this.gl.deleteTexture(old.texture)
        this.images.delete(id)
      }
    for (const [id, source] of images) {
      if (this.images.has(id)) continue
      const texture = this.texture()
      this.upload(source, true)
      this.images.set(id, { source, texture, aspect: source.width / source.height })
    }
  }

  /** `now` is in seconds and only has to move forward. */
  draw(size: Size, photo: Size, items: DrawItem[], now: number): void {
    const { gl } = this
    this.begin(size)
    const usedTexts = new Set<string>()
    const usedItems = new Set<string>()
    const together = new Map<string, Grown[]>()
    for (const draw of items.flatMap((i) => (i.kind === 'content' ? [i] : i.kind === 'blend' ? [i.from, i.to] : []))) {
      const field = isGame(draw.content) && this.masks.get(draw.maskId)?.source
      if (!field) continue
      const key = togetherKey(draw)
      if (!together.has(key)) together.set(key, [])
      together.get(key)!.push({ field, grow: draw.grow })
    }
    const show = (item: ContentDraw, mix: Mix): void => {
      const mask = this.masks.get(item.maskId)
      if (!mask) return
      this.place(item.surface, photo)
      const frame = item.frame.map((p) => ({ x: p.x / photo.width, y: p.y / photo.height })) as Quad
      const [a, b, c, d] = item.frame
      const height = (Math.hypot(a.x - d.x, a.y - d.y) + Math.hypot(b.x - c.x, b.y - c.y)) / 2
      usedItems.add(item.itemId)
      this.content(item, mix, adjugate(unitToQuad(frame)), quadAspect(item.frame), { ...mask, photo, height, frame: item.frame, together: isGame(item.content) ? together.get(togetherKey(item))! : [] },
        this.reliefs.get(item.maskId), now, usedTexts)
    }
    for (const item of items) {
      if (item.kind === 'content') {
        show(item, WHOLLY)
        continue
      }
      if (item.kind === 'blend') {
        const { reveal, wipe } = item
        const mixed = this.startMix(size)
        show(item.from, { reveal, wipe, leaving: true })
        show(item.to, { reveal, wipe, leaving: false })
        this.finishMix(mixed)
        continue
      }
      const mask = item.kind === 'mask' ? this.masks.get(item.id) : undefined
      const texture = (mask ?? this.photo)?.texture
      if (!texture || (item.kind === 'mask' && !mask)) continue
      const { at } = this.use('guides')
      this.place(item.surface, photo)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      this.maskBox(at, photo, mask?.source)
      gl.uniform1i(at('uIsPhoto'), item.kind === 'photo' ? 1 : 0)
      gl.uniform1f(at('uOpacity'), item.kind === 'photo' ? item.opacity : item.fill)
      if (item.kind === 'mask') {
        const { light = 1 } = item
        const [r, g, b] = parseColor(item.color)
        gl.uniform3f(at('uColor'), r * light, g * light, b * light)
        gl.uniform1f(at('uGrow'), item.grow)
        gl.uniform1f(at('uFeather'), item.feather)
        gl.uniform1f(at('uOutline'), item.outline)
      }
      // An outline can be wide in the photo's pixels, so it gets all the room there is.
      this.triangles(photo, mask && (item.kind === 'mask' && !item.outline ? shownBox(mask.source, item.grow, item.feather, photo) : mask.source))
    }
    this.pool.rest(usedItems)
    for (const [key, { texture }] of this.texts)
      if (!usedTexts.has(key)) {
        gl.deleteTexture(texture)
        this.texts.delete(key)
      }
    for (const [id, { texture }] of this.videos)
      if (!usedItems.has(id)) {
        gl.deleteTexture(texture)
        this.videos.delete(id)
      }
    for (const id of this.clocks.keys()) if (!usedItems.has(id)) this.clocks.delete(id)
    this.forgetBoards()
  }

  /** The boards of a game in its place, and the walks through them. */
  private boardsOf(content: Content & { kind: 'effect' }, box: Box, frame: Quad | null, masks: Grown[]): Laid {
    const where = frame ? [...frame.flatMap((p) => [p.x, p.y]), ...masks.flatMap((m) => [numberOf(m.field), m.grow])].join() : `${box.aspect}`
    const cells = CELLS[content.effect] ?? null
    const key = [where, box.x, box.y, box.w, box.h, box.turn, cells, !!content.place].join()
    this.usedBoards.add(where).add(key)
    const known = this.laid.get(key)
    if (known) return known
    let area = this.areas.get(where)
    if (!area) this.areas.set(where, (area = frame ? maskedArea(frame, masks) : wholeArea(box.aspect)))
    const { boards, walks } = boardsIn(areaInBox(area, box), (box.w * box.aspect) / box.h, cells, !!content.place)
    const { gl } = this
    const texture = this.texture()
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST)
    const data = new Float32Array(Math.max(Math.ceil(walks.length / 4 / 256), 1) * 256 * 4)
    data.set(walks)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, data.length / 4 / 256, 0, gl.RGBA, gl.FLOAT, data)
    const laid = { boards, texture }
    this.laid.set(key, laid)
    return laid
  }

  private forgetBoards(): void {
    for (const [key, { texture }] of this.laid)
      if (!this.usedBoards.has(key)) {
        this.gl.deleteTexture(texture)
        this.laid.delete(key)
      }
    for (const key of this.areas.keys()) if (!this.usedBoards.has(key)) this.areas.delete(key)
    this.usedBoards.clear()
  }

  /** Small samples side by side, for choosing an effect. */
  drawTiles(
    size: Size,
    tiles: { x: number; y: number; width: number; height: number; id: string; content: Content }[],
    now: number,
    background: string
  ): void {
    const { gl } = this
    this.begin(size, background)
    this.place(WHOLE, { width: 1, height: 1 })
    if (!this.sample) {
      const source = sampleRelief()
      this.sample = { source, texture: this.reliefTexture(source.width, source.height, source.data) }
    }
    for (const { x, y, width, height, id, content } of tiles) {
      gl.viewport(x, size.height - y - height, width, height)
      const draw = { itemId: id, content, local: 0, grow: 0, feather: 0, seeThrough: false, light: 1 }
      this.content(draw, WHOLLY, [1, 0, 0, 0, 1, 0, 0, 0, 1], width / height, null, this.sample, now, new Set())
    }
    this.forgetBoards()
  }

  private begin(size: Size, background = '#000000'): void {
    const { gl, canvas } = this
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.width = size.width
      canvas.height = size.height
    }
    gl.viewport(0, 0, size.width, size.height)
    gl.clearColor(...parseColor(background), 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  /** Fills the whole frame when there is no mask. `height` is the frame's height in photo pixels. */
  private content(
    item: Pick<ContentDraw, 'itemId' | 'content' | 'local' | 'grow' | 'feather' | 'seeThrough' | 'light'>,
    mix: Mix, frame: Mat3, aspect: number,
    mask: { source: DistanceField; texture: WebGLTexture; photo: Size; height: number; frame: Quad; together: Grown[] } | null,
    relief: { source: Relief; texture: WebGLTexture } | undefined, now: number, usedTexts: Set<string>
  ): void {
    const { gl } = this
    const { content } = item
    let program: Program
    if (content.kind === 'shader') {
      const own = this.own.get(content.shaderId)
      if (own?.building) this.faults(content.shaderId)
      program = own?.program ?? this.use('solid')
      gl.useProgram(program.handle)
      // Black until it is ready.
      gl.uniform3f(program.at('uColor'), ...parseColor((own?.program && content.color) || '#000000'))
      if (own?.program) {
        gl.uniform1i(program.at('uTint'), content.color && !sourceOf(own.source)!.usesColor ? 1 : 0)
        this.setParams(program, own.params, content.values)
        gl.activeTexture(gl.TEXTURE3)
        gl.bindTexture(gl.TEXTURE_2D, this.noise ?? this.noiseTexture())
      }
    } else if (content.kind === 'color' || content.kind === 'effect') {
      program = this.use(content.kind === 'color' ? 'solid' : content.effect)
      gl.uniform3f(program.at('uColor'), ...parseColor(content.color))
    } else {
      const runs = content.kind === 'text' ? runsOf(content) : null
      let picture: Picture | null
      let box: Box | null = null
      if (content.kind === 'text') ({ picture, box } = this.text(content, aspect, usedTexts))
      else {
        picture = this.picture(item.itemId, content, item.local)
        if (picture) box = pictureBox(content.fit, content.place, aspect, picture.aspect)
      }
      program = this.use(picture ? (runs ? 'strip' : 'picture') : 'solid')
      const look = isPicture(content) ? content : null
      // Black until the picture is there.
      gl.uniform3f(program.at('uColor'), ...parseColor((picture && look?.color) || '#000000'))
      if (picture && box) {
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, picture.texture)
        gl.uniform1f(program.at('uPictureAspect'), picture.aspect)
        gl.uniform4f(program.at('uBox'), box.x, box.y, box.w, box.h)
        const [cos, sin] = direction(box.turn)
        gl.uniform2f(program.at('uTurn'), cos, sin)
        const { tiles = 1, runX = 0, runY = 0 } = look ?? {}
        const isMoving = runX !== 0 || runY !== 0
        const wrap = runs || isMoving || tiles > 1 ? gl.REPEAT : gl.MIRRORED_REPEAT
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
        gl.uniform1f(program.at('uTiles'), tiles)
        gl.uniform1i(program.at('uDyed'), look?.color ? 1 : 0)
        // Counted in heights of a tile and along its own sides, so that resizing or turning it never makes it jump.
        const rate = (tiles / 50) * 0.35
        const run = isMoving ? this.clock(item.itemId, (runX * cos - runY * sin) * rate, now, (-runX * sin - runY * cos) * rate) : null
        gl.uniform2f(program.at('uRun'), run ? -(run.value / picture.aspect) % 1 : 0, run ? -run.across % 1 : 0)
        if (runs && content.kind === 'text') {
          const travelled = this.clock(item.itemId, (content.speed / 50) * 0.35, now).value
          const length = runs === 'along' ? box.h * picture.aspect : (box.w * aspect) / picture.aspect
          const ahead = content.scroll === 'left' || content.scroll === 'up'
          gl.uniform1f(program.at('uShift'), ((travelled / length) % 1) * (ahead ? 1 : -1))
          gl.uniform1i(program.at('uAcross'), runs === 'across' ? 1 : 0)
        }
      }
    }
    const { at } = program
    const effect = content.kind === 'effect' || content.kind === 'shader' ? content : null
    gl.uniform1f(at('uTime'), effect ? this.clock(item.itemId, effect.speed / 50, now).value : 0)
    gl.uniform1f(at('uIntensity'), effect ? effect.intensity / 50 : 1)
    gl.uniform1f(at('uRelief'), reliefOf(content) / 50)
    gl.uniform1f(at('uShade'), isPicture(content) ? (content.shade ?? 0) / 100 : 0)
    gl.uniform4f(at('uShapeBox'), ...(relief?.source.box ?? ([0, 0, 1, 1] as const)))
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, relief?.texture ?? this.flat)
    gl.uniformMatrix3fv(at('uFrame'), true, frame)
    gl.uniform1f(at('uAspect'), aspect)
    // Text and pictures turn inside a box of their own.
    const spin = effect ? turnOf(effect) : 0
    gl.uniform2f(at('uSpin'), ...direction(spin))
    const box = isGame(content) ? gameBox(content, aspect) : null
    const [width, height] = box ? [box.w * aspect, box.h] : turnedRoom(spin, aspect)
    gl.uniform1i(at('uBoxed'), box ? 1 : 0)
    gl.uniform2f(at('uAt'), box?.x ?? 0.5, box?.y ?? 0.5)
    gl.uniform2f(at('uRoom'), width, height)
    gl.uniform1f(at('uSize'), effect && !box ? 2 ** ((effect.size - 50) / 25) : 1)
    if (box && isGame(content)) {
      const { boards, texture } = this.boardsOf(content, box, mask?.frame ?? null, mask?.together ?? [])
      gl.activeTexture(gl.TEXTURE4)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.uniform1i(at('uCount'), boards.length)
      gl.uniform4fv(at('uPlaces'), boards.flatMap((b) => [b.x, b.y, b.w, b.h]))
      gl.uniform4fv(at('uBoards'), boards.flatMap((b) => [b.columns, b.rows, b.start, b.length]))
    }
    gl.uniform1f(at('uPhotoToFrame'), mask ? 1 / mask.height : 0)
    if (mask) this.maskBox(at, mask.photo, mask.source)
    gl.uniform1i(at('uWholeFrame'), mask ? 0 : 1)
    gl.uniform1f(at('uGrow'), item.grow)
    gl.uniform1f(at('uFeather'), item.feather)
    gl.uniform1f(at('uReveal'), mix.reveal)
    gl.uniform1i(at('uWipe'), mix.wipe ? 1 : 0)
    gl.uniform1i(at('uLeaving'), mix.leaving ? 1 : 0)
    gl.uniform1i(at('uSeeThrough'), item.seeThrough ? 1 : 0)
    gl.uniform1f(at('uLight'), item.light)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, mask?.texture ?? this.blank)
    if (mask) this.triangles(mask.photo, shownBox(mask.source, item.grow, item.feather, mask.photo))
    else this.triangles()
  }

  private setParams({ at }: Program, params: Param[], values: Record<string, ParamValue>): void {
    const { gl } = this
    for (const p of params) {
      const set = values[p.key]
      const value = typeof set === typeof p.start ? set : p.start
      if (p.type === 'color') {
        const [r, g, b] = parseColor(value as string)
        if (p.parts === 3) gl.uniform3f(at(p.uniform), r, g, b)
        else gl.uniform4f(at(p.uniform), r, g, b, 1)
      } else if (p.type === 'switch' || p.whole) gl.uniform1i(at(p.uniform), Math.round(Number(value)))
      else gl.uniform1f(at(p.uniform), value as number)
    }
  }

  private clock(id: string, rate: number, now: number, rateAcross = 0): Clock {
    const c = this.clocks.get(id) ?? { value: 0, across: 0, last: now }
    // After a pause, such as a hidden window, carry on instead of leaping ahead.
    const passed = Math.min(Math.max(now - c.last, 0), 0.25)
    c.value += passed * rate
    c.across += passed * rateAcross
    c.last = now
    this.clocks.set(id, c)
    return c
  }

  /** Text that only moves or turns is not drawn again. */
  private text(content: TextContent, aspect: number, usedTexts: Set<string>): { picture: Picture; box: Box } {
    const { gl } = this
    const { speed: _speed, turn = 0, x: _x, y: _y, ...look } = content
    const key = JSON.stringify([look, ...textRoom(turn, aspect).map((v) => Math.round(v * 100))])
    usedTexts.add(key)
    let text = this.texts.get(key)
    if (!text) {
      const layout = layoutText(content, aspect)
      const texture = this.texture()
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      this.upload(drawText(content, layout), true)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      text = { texture, layout }
      this.texts.set(key, text)
    }
    const { layout: { canvas, width, height }, texture } = text
    return { picture: { texture, aspect: canvas.width / canvas.height }, box: textBox(content, width, height, aspect) }
  }

  private picture(itemId: string, content: PictureContent, local: number): Picture | null {
    const { gl } = this
    if (content.kind === 'image') return this.images.get(content.imageId) ?? null
    const frame = this.pool.frame(itemId, local)
    let video = this.videos.get(itemId)
    if (!frame) return video ?? null
    if (!video) {
      video = { texture: this.texture(), aspect: 1, shown: -1 }
      this.videos.set(itemId, video)
    }
    if (video.shown !== frame.currentTime) {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, video.texture)
      this.upload(frame, (content.tiles ?? 1) > 1)
      video.shown = frame.currentTime
      video.aspect = frame.videoWidth / frame.videoHeight
    }
    return video
  }

  /** From here until `finishMix`, drawing adds up in a texture of its own. */
  private startMix(size: Size): WebGLTexture {
    const { gl } = this
    if (this.mixer?.size.width !== size.width || this.mixer.size.height !== size.height) {
      if (this.mixer) {
        gl.deleteFramebuffer(this.mixer.frame)
        gl.deleteTexture(this.mixer.texture)
      }
      const texture = this.texture()
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size.width, size.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      const frame = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
      this.mixer = { frame, texture, size }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.mixer.frame)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.blendFunc(gl.ONE, gl.ONE)
    return this.mixer.texture
  }

  private finishMix(texture: WebGLTexture): void {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.use('copy')
    this.place(WHOLE, { width: 1, height: 1 })
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    this.triangles()
  }

  /** Draws the whole mesh, or only what covers a part of the photo. With many small masks that is far less work. */
  private triangles(photo?: Size, part?: { x: number; y: number; width: number; height: number }): void {
    const { gl } = this
    if (!photo || !part) return gl.drawElements(gl.TRIANGLES, STEPS * STEPS * 6, gl.UNSIGNED_SHORT, 0)
    const cells = (from: number, length: number, all: number): [number, number] => [
      Math.max(Math.floor((from / all) * STEPS), 0), Math.min(Math.ceil(((from + length) / all) * STEPS), STEPS)
    ]
    const [left, right] = cells(part.x, part.width, photo.width)
    const [top, bottom] = cells(part.y, part.height, photo.height)
    if (right <= left) return
    for (let y = top; y < bottom; y++) gl.drawElements(gl.TRIANGLES, (right - left) * 6, gl.UNSIGNED_SHORT, (y * STEPS + left) * 6 * 2)
  }

  private place(surface: Surface, photo: Size): void {
    if (surface === this.mesh) return
    this.mesh = surface
    const w = warper(surface)
    const data = new Float32Array((STEPS + 1) ** 2 * 3)
    for (let y = 0, i = 0; y <= STEPS; y++)
      for (let x = 0; x <= STEPS; x++, i += 3)
        data.set(w.raw({ x: (x / STEPS) * photo.width, y: (y / STEPS) * photo.height }), i)
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.positions)
    this.gl.bufferData(this.gl.ARRAY_BUFFER, data, this.gl.DYNAMIC_DRAW)
  }

  dispose(): void {
    this.pool.dispose()
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
