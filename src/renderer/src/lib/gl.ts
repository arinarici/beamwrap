import type { Size, Surface } from '../../../shared/surface'
import { warper } from '../../../shared/surface'

export interface DistanceField extends Size {
  data: Float32Array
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
      /** Line width in canvas pixels, 0 for none. */
      outline: number
    }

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

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform bool uIsPhoto;
uniform vec3 uColor;
uniform float uOpacity, uGrow, uFeather, uOutline;
void main() {
  vec4 texel = texture(uTex, vUv);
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

const STEPS = 48

function parseColor(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export class SceneRenderer {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private uniforms = new Map<string, WebGLUniformLocation | null>()
  private positions: WebGLBuffer
  private photo: { source: ImageBitmap; texture: WebGLTexture } | null = null
  private masks = new Map<string, { source: Float32Array; texture: WebGLTexture }>()

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true })
    if (!gl) throw new Error('WebGL2 is not available')
    this.gl = gl
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link')
    this.program = program
    gl.useProgram(program)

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
    const attribute = (name: string, size: number, data: Float32Array | null): WebGLBuffer => {
      const buffer = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      const location = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0)
      return buffer
    }
    attribute('aUv', 2, new Float32Array(uv))
    this.positions = attribute('aPos', 3, null)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  }

  private texture(): WebGLTexture {
    const gl = this.gl
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }

  setPhoto(source: ImageBitmap | null): void {
    if (this.photo?.source === (source ?? undefined)) return
    if (this.photo) this.gl.deleteTexture(this.photo.texture)
    this.photo = null
    if (!source) return
    const texture = this.texture()
    const { gl } = this
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    this.photo = { source, texture }
  }

  setMasks(fields: Map<string, DistanceField>): void {
    const { gl } = this
    for (const [id, old] of this.masks)
      if (fields.get(id)?.data !== old.source) {
        gl.deleteTexture(old.texture)
        this.masks.delete(id)
      }
    for (const [id, field] of fields) {
      if (this.masks.has(id)) continue
      const texture = this.texture()
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.width, field.height, 0, gl.RED, gl.FLOAT, field.data)
      this.masks.set(id, { source: field.data, texture })
    }
  }

  draw(size: Size, photo: Size, items: DrawItem[]): void {
    const { gl, canvas } = this
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.width = size.width
      canvas.height = size.height
    }
    gl.viewport(0, 0, size.width, size.height)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    let placed: Surface | null = null
    for (const item of items) {
      const texture = item.kind === 'photo' ? this.photo?.texture : this.masks.get(item.id)?.texture
      if (!texture) continue
      if (item.surface !== placed) this.place((placed = item.surface), photo)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.uniform1i(this.uniform('uIsPhoto'), item.kind === 'photo' ? 1 : 0)
      gl.uniform1f(this.uniform('uOpacity'), item.kind === 'photo' ? item.opacity : item.fill)
      if (item.kind === 'mask') {
        gl.uniform3f(this.uniform('uColor'), ...parseColor(item.color))
        gl.uniform1f(this.uniform('uGrow'), item.grow)
        gl.uniform1f(this.uniform('uFeather'), item.feather)
        gl.uniform1f(this.uniform('uOutline'), item.outline)
      }
      gl.drawElements(gl.TRIANGLES, STEPS * STEPS * 6, gl.UNSIGNED_SHORT, 0)
    }
  }

  private uniform(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name))
    return this.uniforms.get(name)!
  }

  private place(surface: Surface, photo: Size): void {
    const w = warper(surface)
    const data = new Float32Array((STEPS + 1) ** 2 * 3)
    for (let y = 0, i = 0; y <= STEPS; y++)
      for (let x = 0; x <= STEPS; x++, i += 3)
        data.set(w.raw({ x: (x / STEPS) * photo.width, y: (y / STEPS) * photo.height }), i)
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.positions)
    this.gl.bufferData(this.gl.ARRAY_BUFFER, data, this.gl.DYNAMIC_DRAW)
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
