import { describe, expect, it } from 'vitest'
import { labelOf, readErrors, readShader } from '../src/shared/shader'
import type { Param } from '../src/shared/shader'

const read = (text: string, fixed?: string[]) => readShader(text, fixed)!
const brief = (params: Param[]) => params.map((p) => (p.type === 'number' ? [p.key, p.min, p.max, p.start] : [p.key, p.type, p.start]))
/** The part between the app's additions, which is the code as it was brought in. */
const body = (glsl: string): string => /#line \d+ 1\n([\s\S]*?)\n#line 1 2/.exec(glsl)![1]

describe('shader code in the app’s own form', () => {
  const ink = `Here is your effect:

\`\`\`glsl
// name: Ink in water
// color: #35C8FF
uniform float swirl;   // 0 to 3, default 1.2
uniform float rings;   // 1 to 20, default 8
uniform vec3 second;   // color, default #ffcc66
uniform bool mirrored; // default true

vec3 effect(vec2 uv, vec2 p, float t, float edge) {
  float n = fbm(p * rings + swirl * t);
  return mix(uColor, second, n) * smoothstep(0.0, 0.1, edge);
}
\`\`\`
Enjoy!`
  it('is found in an answer, with its name, color and controls', () => {
    const s = read(ink)
    expect([s.name, s.color, s.usesColor, s.usesShape, s.wantsPicture]).toEqual(['Ink in water', '#35c8ff', true, false, false])
    expect(brief(s.params)).toEqual([['swirl', 0, 3, 1.2], ['rings', 1, 20, 8], ['second', 'color', '#ffcc66'], ['mirrored', 'switch', true]])
    expect(s.glsl).toContain('uniform float swirl;')
    expect(s.glsl).not.toContain('Enjoy')
  })
  it('keeps its line numbers, for pointing at mistakes', () => {
    const { glsl } = read(ink)
    const start = Number(/#line (\d+) 1/.exec(glsl)![1])
    const at = body(glsl).split('\n').findIndex((l) => l.includes('fbm('))
    expect(ink.split('\n')[start + at - 1]).toContain('float n = fbm(')
  })
  it('may use what the app offers, or bring its own under the same name', () => {
    const own = read(`float noise(vec2 q) { return fract(q.x); }
      vec3 effect(vec2 uv, vec2 p, float t, float edge) { return uColor * noise(p) * fbm(p) * normal.z; }`)
    expect(own.glsl).toContain('float noise_own(vec2 q)')
    expect(own.glsl).toContain('uColor * noise_own(p) * fbm(p) * normal.z')
    expect(own.usesShape).toBe(true)
  })
  it('may declare the app’s own uniforms again', () => {
    const s = read('uniform vec3 uColor;\nuniform float uTime;\nvec3 effect(vec2 uv, vec2 p, float t, float edge) { return uColor * uTime; }')
    expect(body(s.glsl)).not.toContain('uniform')
    expect([s.params.length, s.usesColor]).toEqual([0, true])
  })
})

describe('shaders from elsewhere', () => {
  it('Shadertoy: numbers at the top become sliders, others stay', () => {
    const s = read(`// "Rings" by somebody
#define SPEED 1.5
#define PI 3.14159
#define STEPS 64
const float zoom = 4.0; // 1 to 10
#define t iTime
float hash(float n) { const float k = 2.0; return fract(sin(n) * k); }
void mainImage( out vec4 fragColor, in vec2 fragCoord )
{
    vec2 uv = (2.0*fragCoord - iResolution.xy) / iResolution.y;
    vec3 normal = texture(iChannel0, uv).rgb;
    fragColor.rgb = normal * hash(t * SPEED) * zoom;
}`)
    expect(brief(s.params)).toEqual([['SPEED', 0, 3, 1.5], ['zoom', 1, 10, 4]])
    expect([s.name, s.usesColor, s.wantsPicture]).toEqual(['Rings', false, true])
    expect(s.glsl).toContain('#define PI 3.14159')
    expect(s.glsl).toContain('#define STEPS 64')
    expect(s.glsl).toContain('uniform float SPEED;')
    expect(s.glsl).toContain('float hash_own(float n)')
    expect(s.glsl).toContain('vec3 normal_own = texture(uNoise, uv).rgb')
    expect(s.glsl).toContain('iTime = pm_t;')
    // The app's code comes after the macro called t, and may not trip over it.
    expect(s.glsl.split('#line 1 2')[1]).not.toMatch(/\bt\b/)
  })
  it('leaves numbers alone that have to stay as they are', () => {
    const code = '#define SPEED 1.5\n#define SIZE 2.0\nvoid mainImage(out vec4 o, vec2 p) { o = vec4(SPEED * SIZE); }'
    expect(brief(read(code, ['SIZE']).params)).toEqual([['SPEED', 0, 3, 1.5]])
    expect(read(code, ['SIZE']).glsl).toContain('#define SIZE 2.0')
  })
  it('plain GLSL of the older kind', () => {
    const s = read(`#ifdef GL_ES
precision mediump float;
#endif
uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_time;
uniform float u_ringCount; // 2.0 - 12.0
uniform sampler2D u_tex0;
varying vec2 vUv;
float round(float x) { return floor(x + 0.5); }
void main() {
  vec2 st = gl_FragCoord.xy / u_resolution.xy;
  float sample = round(st.x * u_ringCount + u_time);
  gl_FragColor = texture2D(u_tex0, vUv) * sample;
}`)
    expect(brief(s.params)).toEqual([['u_ringCount', 2, 12, 7]])
    expect(s.params[0].label).toBe('Ring count')
    for (const part of ['u_time = pm_t;', 'u_resolution = pm_res;', 'u_mouse = vec2(0.0);', 'vUv_own = pm_coord.xy / pm_res;', 'float round_own(float x)', 'float sample_own', 'pm_out = texture(uNoise, vUv_own)', 'void pm_main()'])
      expect(s.glsl).toContain(part)
    expect(s.glsl).not.toMatch(/varying|precision mediump|gl_Frag|texture2D/)
  })
  it('three.js: finds the fragment shader and the starting values in the script', () => {
    const s = read(`const material = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uGlow: { value: 0.35 }, uTint: { value: new THREE.Color(0xFF8800) } },
  vertexShader: \`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * vec4(position, 1.0); }\`,
  fragmentShader: \`
    uniform float uTime, uGlow;
    uniform vec3 uTint;
    varying vec2 vUv;
    void main() { gl_FragColor = vec4(uTint * uGlow * sin(uTime + vUv.x), 1.0); }
  \`
})`)
    expect(brief(s.params)).toEqual([['uGlow', 0, 0.7, 0.35], ['uTint', 'color', '#ff8800']])
    expect(s.params[1].uniform).toBe('uTint_own')
    expect(s.glsl).not.toContain('gl_Position')
  })
  it('newer GLSL with its own output', () => {
    const s = read(`#version 300 es
precision highp float;
in vec2 v_uv;
layout(location = 0) out vec4 outColor;
uniform float time;
void main() { outColor = vec4(v_uv, sin(time), 1.0); }`)
    expect(s.glsl).toContain('vec4 outColor_own;')
    expect(s.glsl).toContain('return outColor_own.rgb')
    expect(s.glsl).not.toMatch(/#version|layout/)
  })
  it('ISF: takes its controls from the description at the top', () => {
    const s = read(`/*{
  "DESCRIPTION": "Soft stripes",
  "INPUTS": [
    { "NAME": "width", "TYPE": "float", "MIN": 0.1, "MAX": 2.0, "DEFAULT": 0.5, "LABEL": "Stripe width" },
    { "NAME": "tint", "TYPE": "color", "DEFAULT": [1.0, 0.5, 0.0, 1.0] },
    { "NAME": "flip", "TYPE": "bool", "DEFAULT": 1 },
    { "NAME": "inputImage", "TYPE": "image" }
  ]
}*/
void main() {
  vec2 uv = isf_FragNormCoord;
  gl_FragColor = tint * step(width, fract(uv.x * 4.0 + TIME)) + IMG_THIS_PIXEL(inputImage);
}`)
    expect(brief(s.params)).toEqual([['width', 0.1, 2, 0.5], ['tint', 'color', '#ff8000'], ['flip', 'switch', true]])
    expect([s.name, s.params[0].label, s.wantsPicture, s.hasPasses]).toEqual(['Soft stripes', 'Stripe width', true, false])
  })
  it('says when there is no shader', () => {
    for (const text of ['', 'Sorry, I cannot do that.', '<svg><path d="M0 0"/></svg>', 'function main() { return 1 }']) expect(readShader(text)).toBe(null)
  })
})

describe('loops', () => {
  const loops = (code: string): number => read(`void mainImage(out vec4 o, vec2 p) { float x = 0.0; ${code} o = vec4(x); }`).glsl.split('++pm_loops').length - 1
  it('get a limit, all of them', () => {
    expect(loops('while (true) { x += 1.0; }')).toBe(1)
    expect(loops('for (;;) { x += 1.0; if (x > 5.0) break; }')).toBe(1)
    expect(loops('for (int i = 0; i < int(p.x); i++) x += 1.0;')).toBe(1)
    expect(loops('do { x += 1.0; } while (x < 5.0);')).toBe(1)
    expect(loops('for (int i = 0; i < 100000; i++) x += 1.0;')).toBe(1)
    expect(loops('for (int i = 0; i < 64; i++) { for (float j = 0.0; j < 4.0; j += 1.0) x += j; }')).toBe(2)
  })
})

describe('words', () => {
  it('names controls', () => {
    expect(['u_ringCount', 'uGlow', 'NUM_RINGS', 'swirl', 'kaleido', 'iterations'].map(labelOf)).toEqual(['Ring count', 'Glow', 'Num rings', 'Swirl', 'Kaleido', 'Iterations'])
  })
  it('points at mistakes in the pasted code', () => {
    expect(readErrors("ERROR: 1:12: 'foo' : undeclared identifier\nERROR: 1:13: 'noise_own' : no matching\nERROR: 2:3: 'x' : bad\n\0")).toEqual([
      { line: 12, what: "'foo' : undeclared identifier" },
      { line: 13, what: "'noise' : no matching" },
      { line: null, what: "'x' : bad" }
    ])
  })
})
