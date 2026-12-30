// Effects made from pasted code: every form of it, mistakes, code that is too heavy, sliders, and keeping them.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { BLUE, GREEN, OFFLINE, RED, YELLOW, Session, colorProportions, contentStage, shots } from './helpers.mjs'

const CURTAIN = `Here you go:

\`\`\`glsl
// name: Curtain
// color: #00ff00
uniform float share;  // 0 to 1, default 0.5
uniform bool flip;    // default false

vec3 effect(vec2 uv, vec2 p, float t, float edge) {
  bool on = uv.x < share;
  if (flip) on = !on;
  return on ? uColor : vec3(0.0);
}
\`\`\``

const plain = (color) => `void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n  fragColor = vec4(${color}, 1.0);\n}`

/** Real code of each kind, which only has to run and draw something. */
const KINDS = {
  Shadertoy: `#define t iTime
#define MAX_STEPS 60
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
float map(vec3 p) { p.xy *= rot(t * .3); p.z = mod(p.z + t, 4.) - 2.; return length(p.xy) - 1.2 + .2 * sin(p.z * 3.); }
void mainImage( out vec4 fragColor, in vec2 fragCoord ) {
  vec2 uv = (fragCoord - .5 * iResolution.xy) / iResolution.y;
  vec3 ro = vec3(0), rd = normalize(vec3(uv, .7)); float depth = 0.;
  for (int i = 0; i < MAX_STEPS; i++) depth += abs(map(ro + rd * depth)) * .5;
  fragColor = vec4(.5 + .5 * cos(depth + vec3(0, 2, 4)), 1.0);
}`,
  'old GLSL': `#ifdef GL_ES
precision mediump float;
#endif
uniform float time;
uniform vec2 resolution;
uniform float u_bands; // 2.0 - 20.0
void main( void ) {
  vec2 position = gl_FragCoord.xy / resolution.xy;
  gl_FragColor = vec4(vec3(0.5 + 0.5 * sin(position.y * u_bands * 6.0 + time)), 1.0);
}`,
  ISF: `/*{ "INPUTS": [
  { "NAME": "width", "TYPE": "float", "MIN": 0.05, "MAX": 0.95, "DEFAULT": 0.5, "LABEL": "Stripe width" },
  { "NAME": "tint", "TYPE": "color", "DEFAULT": [1.0, 0.5, 0.0, 1.0] } ] }*/
void main() {
  vec2 uv = isf_FragNormCoord;
  gl_FragColor = tint * step(width, fract(uv.x * 6.0 + TIME * 0.2));
}`,
  'three.js': `const material = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uGlow: { value: 0.35 } },
  vertexShader: \`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }\`,
  fragmentShader: \`
    uniform float uTime; uniform float uGlow; varying vec2 vUv;
    void main() { gl_FragColor = vec4(vec3(uGlow / abs(sin(distance(vUv, vec2(0.5)) * 20.0 - uTime))), 1.0); }\`
})`
}

/** Everything that an AI is told it may use. */
const HELPERS = `vec3 effect(vec2 uv, vec2 p, float t, float edge) {
  float n = hash(p) + noise(p) + fbm(p * 2.0 + t);
  return shiftHue(uColor, 0.3) * n * depth * smoothstep(0.0, 0.1, edge) + max(normal.z, 0.0) * uv.xyx;
}`

const INK = `// name: Ink drops
// color: #35c8ff
uniform float swirl;       // 0 to 3, default 1.2
uniform float drops;       // 1 to 12, default 7
uniform vec3 secondColor;  // color, default #ff5ea8

float ring(vec2 q, float r) {
  return exp(-abs(length(q) - r) * 18.0);
}

vec3 effect(vec2 uv, vec2 p, float t, float edge) {
  vec2 q = p + 0.12 * swirl * vec2(fbm(p * 3.0 + t * 0.2), fbm(p * 3.0 - t * 0.15));
  vec3 col = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    if (float(i) >= drops) break;
    float k = float(i);
    float age = fract(t * 0.12 + hash(vec2(k, 3.0)));
    vec2 at = vec2(hash(vec2(k, 1.0)) - 0.5, hash(vec2(k, 2.0)) - 0.5) * 1.4;
    col += mix(uColor, secondColor, hash(vec2(k, 5.0))) * ring(q - at, age * 0.6) * (1.0 - age) * 1.6;
  }
  return col * smoothstep(0.0, 0.05, edge);
}`

const BROKEN = 'vec3 effect(vec2 uv, vec2 p, float t, float edge) {\n  vec3 c = colr;\n  return c;\n}'
/** These would stop every picture on the Mac if they ran the way they are. */
const HEAVY = [
  'void mainImage(out vec4 o, vec2 p) { float x = 0.0; while (true) { x += sin(x + p.x); } o = vec4(x); }',
  'void mainImage(out vec4 o, vec2 p) { float x = p.x; for (int i = 0; i < 900; i++) for (int j = 0; j < 900; j++) for (int k = 0; k < 200; k++) x = sin(x + float(j)) * 1.01; o = vec4(x); }'
]

await new Session().run(async (s) => {
  let { page, projector, share, shows, items } = await contentStage(s)
  const dialog = page.locator('.shader-dialog')
  const result = page.locator('.shader-result')
  const add = page.getByRole('button', { name: 'Add effect' })
  const bring = page.getByRole('button', { name: 'Add your own…' })
  const code = page.getByRole('textbox', { name: 'Paste the code here' })
  const tile = (name) => page.locator('.own-tile').getByRole('button', { name, exact: true })
  const near = async (color, wanted, what) => {
    let now
    for (const end = Date.now() + 5000; Date.now() < end; await projector.waitForTimeout(50)) {
      now = await share(color)
      if (Math.abs(now - wanted) < 0.02) return
    }
    assert.fail(`${what}: ${now} instead of ${wanted}`)
  }
  /** Pastes code into the open dialog and waits for what comes of it. */
  const paste = async (text, says) => {
    await code.fill(text)
    await result.getByText(says).waitFor()
  }

  await bring.click()
  await page.getByRole('textbox', { name: 'Tell the AI what you want' }).fill('ink drops spreading in water')
  await paste(INK, 'It works ✓')
  await result.getByText('you can change: Swirl, Drops, Second color.').waitFor()
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${shots}/16-own-effect.png` })
  await add.click()
  await page.getByRole('slider', { name: 'Swirl' }).waitFor()
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${shots}/17-own-sliders.png` })
  await page.getByRole('button', { name: 'Delete Ink drops' }).click()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await page.getByRole('button', { name: 'Remove Ink drops' }).click()

  // The app's own form, the way an AI answers.
  await bring.click()
  await paste(CURTAIN, 'It works ✓')
  await result.getByText('you can change: Share, Flip.').waitFor()
  await add.click()
  await shows(GREEN, 'the new effect')
  const half = await share(GREEN)
  await page.getByRole('slider', { name: 'Share' }).fill('1')
  await near(GREEN, half * 2, 'the slider from the code')
  await page.getByRole('slider', { name: 'Share' }).fill('0.25')
  await near(GREEN, half / 2, 'the slider from the code')
  await page.getByRole('group', { name: 'Flip' }).getByRole('button', { name: 'On' }).click()
  await near(GREEN, half * 1.5, 'the switch from the code')
  await page.locator('input[type=color]').fill('#0000ff')
  await near(BLUE, half * 1.5, 'the color')
  await page.getByRole('button', { name: 'Put its sliders back' }).click()
  await near(BLUE, half, 'the sliders when they are put back')
  const [{ content }] = await items()
  assert.deepEqual([content.kind, content.color, content.values], ['shader', '#0000ff', {}])
  // The left half of the mask, then the upper half.
  assert.ok(Math.abs((await colorProportions(projector, BLUE)) - 0.8) < 0.03)
  await page.getByRole('slider', { name: 'Turn' }).fill('90')
  await projector.waitForTimeout(150)
  await near(BLUE, half, 'the turned effect')
  const turned = await colorProportions(projector, BLUE)
  assert.ok(Math.abs(turned - 3.2) < 0.1, `the turned half is ${turned} times as wide as high`)
  s.ok('pasted code runs on the projector, with sliders and switches of its own')

  await page.getByRole('button', { name: 'Remove Curtain' }).click()
  for (const [name, text] of Object.entries(KINDS)) {
    await bring.click()
    await paste(text, 'It works ✓')
    await page.getByRole('textbox', { name: 'Name it' }).fill(name)
    await add.click()
    await page.locator('.panel h2', { hasText: name }).waitFor()
    let dark = 1
    for (const end = Date.now() + 5000; Date.now() < end && dark > 0.98; ) dark = await share([0, 0, 0])
    assert.ok(dark < 0.98, `${name} draws nothing`)
    await page.getByRole('button', { name: `Remove ${name}` }).click()
  }
  assert.equal(await page.locator('.own-tile').count(), 5)
  s.ok('Shadertoy, old GLSL, ISF and three.js code all work')

  // Mistakes.
  await bring.click()
  await paste('Sorry, I cannot help with that.', 'There is no shader in this text.')
  await paste(BROKEN, "Line 2: 'colr' : undeclared identifier")
  assert.ok(await add.isDisabled())
  // The real clipboard belongs to whoever runs this.
  await page.evaluate(() => {
    navigator.clipboard.write = async ([item]) => {
      window.copied = await (await item.getType('text/plain')).text()
    }
  })
  await page.getByRole('button', { name: 'Copy this for the AI' }).click()
  await page.getByRole('button', { name: 'Copied' }).waitFor()
  assert.match(await page.evaluate(() => window.copied), /Line 2: 'colr'.*\n +vec3 c = colr;/)
  await page.getByRole('textbox', { name: 'Tell the AI what you want' }).fill('a curtain')
  await page.getByRole('button', { name: 'Copy request' }).click()
  await page.waitForFunction(() => window.copied.includes('a curtain'))
  for (const text of HEAVY) await paste(text, 'This is too heavy for this Mac')
  assert.ok(await add.isDisabled())
  await paste(HELPERS, 'It works ✓')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  s.ok('mistakes are named, and code that is too heavy is turned away')

  // An effect with colors of its own can be given another one.
  await page.evaluate((text) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }))
  }, plain('1.0, 0.0, 0.0'))
  await result.getByText('It works ✓').waitFor()
  await page.getByRole('textbox', { name: 'Name it' }).fill('Red')
  await add.click()
  await shows(RED, 'code pasted into the window')
  await page.getByRole('button', { name: 'One I pick' }).click()
  await page.locator('input[type=color]').fill('#ffff00')
  let red = 1
  for (const end = Date.now() + 5000; Date.now() < end && red > 0; ) red = await share(RED)
  assert.equal(red, 0)
  await page.getByRole('button', { name: 'Its own' }).click()
  await shows(RED, 'the color it has itself')
  s.ok('code can be pasted into the window, and its colors changed')

  // Changing the code changes it wherever it shows.
  await page.getByRole('button', { name: 'Change its code…' }).click()
  await paste(plain('0.0, 1.0, 0.0'), 'It works ✓')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await shows(GREEN, 'the changed code')
  await s.menu('Undo')
  await shows(RED, 'the code from before')

  // Swapping what an item shows, both ways.
  await page.locator('.tile', { hasText: 'Curtain' }).click()
  await shows(GREEN, 'the other effect')
  assert.equal(await page.locator('.clip').count(), 1)
  await page.locator('.tile', { hasText: 'Aurora' }).click()
  assert.equal((await items())[0].content.effect, 'aurora')
  await page.locator('.tile', { hasText: 'Curtain' }).click()
  await shows(GREEN, 'the effect again')
  s.ok('its code can be changed, undone, and swapped with the other effects')

  // The graphics card gives up: the picture comes back by itself.
  await projector.evaluate(() => document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await projector.waitForTimeout(200)
  await near(GREEN, half, 'the picture after a graphics fault')
  s.problems.length = 0
  s.ok('the picture comes back after a graphics fault')

  const file = await s.save()
  assert.equal(file.version, 16)
  assert.deepEqual(Object.values(file.shaders).map((x) => x.name), ['Curtain'], 'only what is used goes into the project')

  // Deleting one leaves the projects that show it alone.
  await page.getByRole('button', { name: 'Delete Red' }).click()
  assert.equal(await tile('Red').count(), 0)
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await tile('Red').waitFor()
  await page.getByRole('button', { name: 'Delete Curtain' }).click()
  await page.getByRole('button', { name: 'Keep in My effects' }).waitFor()
  await near(GREEN, half, 'an effect that was deleted from the list')

  await page.getByRole('button', { name: 'Presets' }).click()
  await page.locator('.tile', { hasText: 'Aurora' }).waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  await s.app.close()

  page = await s.launch(OFFLINE)
  await s.dialogs(s.project)
  await s.menu('Open…')
  await page.getByRole('button', { name: 'Content' }).first().click()
  projector = await s.openPreview()
  await projector.locator('canvas').waitFor()
  for (const end = Date.now() + 8000; Date.now() < end && (await share(GREEN, projector)) < half - 0.02; ) await projector.waitForTimeout(50)
  assert.ok(Math.abs((await share(GREEN, projector)) - half) < 0.02, 'the reopened project shows its effect')
  await page.locator('.clip').first().click()
  await page.getByRole('button', { name: 'Keep in My effects' }).click()
  await page.locator('.own-tile', { hasText: 'Curtain' }).waitFor()
  assert.equal(await page.locator('.own-tile').count(), 6)
  assert.equal(await page.locator('.tile', { hasText: 'Aurora' }).count(), 0, 'Presets stay folded')
  await page.getByRole('button', { name: 'Presets' }).click()
  await page.locator('.tile', { hasText: 'Aurora' }).waitFor()
  s.ok('effects are kept for every project, and projects carry the ones they show')

  // A file dropped on the window.
  const path = join(s.work, 'Drops.frag')
  writeFileSync(path, plain('1.0, 1.0, 0.0'))
  await s.dropFiles([path])
  await page.locator('.shader-result').getByText('It works ✓').waitFor()
  await page.getByRole('button', { name: 'Add effect' }).click()
  for (const end = Date.now() + 5000; Date.now() < end && (await share(YELLOW, projector)) < 0.02; ) await projector.waitForTimeout(50)
  assert.ok((await share(YELLOW, projector)) > 0.02, 'the dropped file shows')
  s.ok('a shader file can be dropped on the window')
  assert.deepEqual(s.problems, [])
})
