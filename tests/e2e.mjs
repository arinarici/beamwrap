// Drives the built app the way a person would. The AI model is downloaded once
// and kept in node_modules/.cache for later runs.
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'

// PACKAGED=1 tests the app inside release/ instead of the build in out/.
const packaged = !!process.env.PACKAGED
const executablePath = packaged
  ? 'release/mac-arm64/Projection Mapper.app/Contents/MacOS/Projection Mapper'
  : createRequire(import.meta.url)('electron')
const cache = 'node_modules/.cache/projection-mapper-models'
const shots = packaged ? mkdtempSync(join(tmpdir(), 'pm-e2e-shots-')) : 'docs/screenshots'
const userData = mkdtempSync(join(tmpdir(), 'pm-e2e-'))
const work = mkdtempSync(join(tmpdir(), 'pm-e2e-files-'))
mkdirSync(shots, { recursive: true })
if (existsSync(cache)) cpSync(cache, join(userData, 'models'), { recursive: true })

const started = Date.now()
const ok = (what) => console.log(`  ok ${what} (${((Date.now() - started) / 1000).toFixed(1)}s)`)

async function launch(...extra) {
  const app = await _electron.launch({ executablePath, args: [...(packaged ? [] : ['.']), `--user-data-dir=${userData}`, ...extra] })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  const problems = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.getByRole('heading', { level: 1 }).or(page.locator('.workspace')).first().waitFor()
  return { app, page, problems }
}

/** Share of canvas pixels close to a color, and the canvas size. */
const colorShare = (page, [r, g, b]) =>
  page.locator('canvas').evaluate(
    (c, [r, g, b]) => {
      const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
      ctx.drawImage(c, 0, 0)
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 0; i < d.length; i += 4)
        if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 30) n++
      return n / (d.length / 4)
    },
    [r, g, b]
  )

const drawPhoto = (page) =>
  page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 1200
    const x = c.getContext('2d')
    const wall = x.createLinearGradient(0, 0, 1600, 1200)
    wall.addColorStop(0, '#d9d2c4')
    wall.addColorStop(1, '#aba390')
    x.fillStyle = wall
    x.fillRect(0, 0, 1600, 1200)
    x.fillStyle = '#6b4a30'
    x.fillRect(0, 1060, 1600, 140)
    // Guitar
    x.fillStyle = '#2b1a10'
    x.fillRect(572, 130, 56, 520)
    x.fillRect(556, 70, 88, 90)
    x.fillStyle = '#b5541c'
    x.beginPath()
    x.ellipse(600, 660, 150, 130, 0, 0, 7)
    x.ellipse(600, 870, 205, 175, 0, 0, 7)
    x.fill()
    x.fillStyle = '#1c0f08'
    x.beginPath()
    x.arc(600, 740, 58, 0, 7)
    x.fill()
    // Box
    x.fillStyle = '#3c6e8f'
    x.fillRect(1060, 740, 340, 330)
    return c.toDataURL('image/png').split(',')[1]
  })

let { app, page, problems } = await launch()
const stubDialogs = (openPath, savePath) =>
  app.evaluate(
    ({ dialog }, [openPath, savePath]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [openPath] })
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: savePath })
    },
    [openPath, savePath]
  )
const clickPhotoAt = async (x, y, options) => {
  const box = await page.locator('.mask-surface').boundingBox()
  await page.mouse.move(box.x + (x / 1600) * box.width, box.y + (y / 1200) * box.height)
  await page.mouse.click(box.x + (x / 1600) * box.width, box.y + (y / 1200) * box.height, options)
}
const settled = () => page.waitForFunction(() => !document.querySelector('.mask-surface.busy'), null, { timeout: 60000 })
const menu = (label) =>
  app.evaluate(({ Menu }, label) => {
    for (const top of Menu.getApplicationMenu().items)
      top.submenu?.items.find((i) => i.label === label)?.click()
  }, label)
const maskFile = async () => JSON.parse(readFileSync(join(work, 'My wall.pmap'), 'utf8'))
const save = async () => {
  rmSync(join(work, 'My wall.pmap'), { force: true })
  await menu('Save')
  for (let i = 0; i < 100 && !existsSync(join(work, 'My wall.pmap')); i++) await page.waitForTimeout(50)
  return maskFile()
}

try {
  const photoPath = join(work, 'Guitar.png')
  writeFileSync(photoPath, Buffer.from(await drawPhoto(page), 'base64'))
  await stubDialogs(photoPath, join(work, 'My wall.pmap'))
  await page.screenshot({ path: `${shots}/1-photo.png` })

  const heic = join(work, 'iPhone.heic')
  execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', photoPath, '--out', heic], { stdio: 'ignore' })
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: 'e2e' })))
  await page.locator('#e2e').setInputFiles(heic)
  await page.evaluate(() => {
    const input = document.querySelector('#e2e')
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(input.files[0])
    document.querySelector('.app').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
    input.remove()
  })
  await page.locator('.mask-surface').waitFor()
  ok('a dropped HEIC photo opens')

  await page.getByRole('navigation').getByRole('button', { name: /Photo/ }).click()
  await page.getByRole('button', { name: 'Choose another photo…' }).click()
  await page.locator('.mask-surface').waitFor()
  ok('photo opens')

  await page.waitForFunction(() => ![...document.querySelectorAll('.tool')].some((b) => b.disabled), null, { timeout: 180000 })
  if (!existsSync(cache)) cpSync(join(userData, 'models'), cache, { recursive: true })
  ok('model is downloaded')

  await clickPhotoAt(600, 940)
  await page.waitForTimeout(200)
  await settled()
  await page.waitForFunction(() => document.querySelectorAll('.click').length === 1)
  ok('first click makes a mask')
  await clickPhotoAt(600, 350)
  await page.waitForTimeout(100)
  await settled()
  ok('second click refines it')
  await page.getByRole('button', { name: 'New mask' }).click()
  await page.getByRole('button', { name: 'Shape' }).click()
  for (const [x, y] of [[1060, 740], [1400, 740], [1400, 1070], [1060, 1070], [1060, 740]]) await clickPhotoAt(x, y)
  await page.waitForTimeout(200)
  assert.equal(await page.locator('.mask-list li').count(), 2)
  const outline = async () => (await save()).masks[1].shapes.map((s) => s.points)
  const drawn = await outline()
  assert.equal(drawn[0].length, 4)
  ok('shape tool makes a second mask')

  const dragPhoto = async ([x0, y0], [x1, y1]) => {
    const box = await page.locator('.mask-surface').boundingBox()
    const at = (x, y) => [box.x + (x / 1600) * box.width, box.y + (y / 1200) * box.height]
    await page.mouse.move(...at(x0, y0))
    await page.mouse.down()
    await page.mouse.move(...at(x1, y1), { steps: 6 })
    await page.mouse.up()
    await page.waitForTimeout(150)
  }
  const near = (p, x, y) => assert.ok(Math.hypot(p.x - x, p.y - y) < 4, `${p.x},${p.y} is not near ${x},${y}`)
  await dragPhoto([1400, 740], [1450, 700])
  near((await outline())[0][1], 1450, 700)
  await dragPhoto([1230, 1070], [1230, 1130])
  const bent = (await outline())[0]
  assert.ok(bent[2].out && bent[3].in, 'the line did not bend')
  await clickPhotoAt(1060, 900)
  await page.waitForTimeout(100)
  assert.equal((await outline())[0].length, 5)
  await page.getByRole('button', { name: 'Curve', exact: true }).click()
  await page.waitForTimeout(100)
  assert.ok((await outline())[0][4].smooth)
  await page.screenshot({ path: `${shots}/2-mask.png` })
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(100)
  assert.equal((await outline())[0].length, 4)
  await dragPhoto([1230, 900], [1130, 850])
  near((await outline())[0][0], 960, 690)
  ok('a finished shape can be moved, bent, and given or stripped of points')
  for (let i = 0; i < 6; i++) await menu('Undo')
  await page.waitForTimeout(200)
  assert.deepEqual(await outline(), drawn)
  ok('every shape edit can be undone')

  await clickPhotoAt(100, 300)
  await dragPhoto([300, 300], [380, 300])
  await clickPhotoAt(300, 600)
  await menu('Undo')
  await clickPhotoAt(200, 600)
  await clickPhotoAt(100, 300)
  await page.waitForTimeout(200)
  const pen = (await outline())[1]
  assert.equal(pen.length, 3)
  assert.ok(pen[1].smooth && Math.abs(pen[1].out.x - 80) < 4 && Math.abs(pen[1].in.x + 80) < 4)
  near(pen[2], 200, 600)
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(100)
  assert.deepEqual(await outline(), drawn)
  ok('the pen draws curves, undo takes back one point, Backspace deletes the shape')

  await page.getByRole('button', { name: 'Next: align it' }).click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  const second = app.waitForEvent('window')
  await page.getByRole('button', { name: 'Open preview window' }).click()
  const projector = await second
  projector.on('pageerror', (e) => problems.push(String(e)))
  await projector.locator('.point').nth(3).waitFor()
  ok('projector window shows the points')

  const corner = page.locator('.projector [data-point=c1]')
  const from = await corner.boundingBox()
  const cx = from.x + from.width / 2
  const cy = from.y + from.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 40, cy + 30, { steps: 6 })
  await page.mouse.up()
  const saved1 = await save()
  await page.keyboard.press('ArrowRight')
  const saved2 = await save()
  const width = await projector.locator('canvas').evaluate((c) => c.width)
  assert.ok(Math.abs((saved2.shared.dst[1].x - saved1.shared.dst[1].x) * width - 1) < 1e-6)
  ok('dragging and arrow keys move a corner, arrow by exactly 1 px')

  const pbox = await projector.locator('[data-point=c0]').boundingBox()
  const px = pbox.x + pbox.width / 2
  const py = pbox.y + pbox.height / 2
  await projector.mouse.move(px, py)
  await projector.mouse.down()
  await projector.mouse.move(px - 30, py + 20, { steps: 5 })
  await projector.mouse.up()
  await page.waitForTimeout(150)
  const saved3 = await save()
  assert.ok(saved3.shared.dst[0].x < saved2.shared.dst[0].x - 0.01)
  ok('points can be dragged on the projector too')

  await menu('Undo')
  await page.waitForTimeout(100)
  assert.deepEqual((await save()).shared.dst[0], saved2.shared.dst[0])
  await menu('Redo')
  ok('undo takes back the whole drag in one step')

  await page.getByRole('button', { name: '4×4' }).click()
  await page.locator('.projector [data-point=g12]').waitFor()
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${shots}/3-align.png` })
  await projector.screenshot({ path: `${shots}/4-projector-align.png` })
  await page.getByRole('button', { name: 'Mask 2' }).click()
  await page.getByText('Follow the shared alignment').waitFor()
  const box = (await save()).masks[1].own
  assert.equal(box.grid, 4)
  for (const [i, [x, y]] of [[1060, 740], [1400, 740], [1400, 1070], [1060, 1070]].entries())
    assert.ok(Math.hypot(box.src[i].x - x, box.src[i].y - y) < 6, `point ${i + 1} is not on the box corner`)
  ok('bend grid and separate alignment')

  await page.keyboard.press('Space')
  await projector.waitForFunction(() => !document.querySelector('.point'))
  await page.waitForTimeout(200)
  const cyan = await colorShare(projector, [0x35, 0xc8, 0xff])
  const pink = await colorShare(projector, [0xff, 0x5f, 0xa2])
  assert.ok(cyan > 0.02 && pink > 0.02, `mask colors on projector: ${cyan}, ${pink}`)
  const black = await colorShare(projector, [0, 0, 0])
  assert.ok(black + cyan + pink > 0.98, `stray light in show mode: ${1 - black - cyan - pink}`)
  await projector.screenshot({ path: `${shots}/5-projector-show.png` })
  ok('Space switches to Show mode: masks only, no guides')
  const reference = await save()
  assert.ok(statSync(join(work, 'My wall.pmap')).size > 10000)
  await page.waitForTimeout(1500)
  assert.deepEqual(problems, [])
  await app.close()

  ;({ app, page, problems } = await launch('--host-resolver-rules=MAP * ~NOTFOUND'))
  await page.locator('.projector').waitFor()
  await stubDialogs(join(work, 'My wall.pmap'), join(work, 'My wall.pmap'))
  assert.deepEqual(await save(), reference)
  ok('restart restores the project from autosave')
  await page.getByRole('navigation').getByRole('button', { name: /Mask/ }).click()
  await page.getByRole('button', { name: 'New mask' }).click()
  await page.getByRole('button', { name: 'Click to select' }).click()
  await clickPhotoAt(1230, 900)
  await page.waitForTimeout(200)
  await settled()
  const third = (await save()).masks[2]
  assert.equal(third.clicks.length, 1)
  assert.deepEqual(problems, [])
  ok('smart selection works with no network')
  const before = (await save()).shared
  await page.getByRole('button', { name: 'Delete mask' }).nth(2).click()
  await page.waitForTimeout(100)
  const after = (await save()).shared
  assert.ok(after.touched && after.src[2].x < before.src[2].x - 100, 'points did not follow the masks')
  ok('points follow the masks after aligning')
  console.log('all passed')
} catch (e) {
  console.error('problems:', problems)
  await page.screenshot({ path: join(work, 'failure.png') }).catch(() => {})
  console.error('screenshot:', join(work, 'failure.png'))
  console.error(e)
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
  rmSync(userData, { recursive: true, force: true })
  if (!process.exitCode) rmSync(work, { recursive: true, force: true })
}
