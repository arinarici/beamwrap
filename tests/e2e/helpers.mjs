// Shared by the end-to-end tests: starts the built app and drives it the way a person would.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
/** The AI model is downloaded once and kept here for later runs. */
export const cache = 'node_modules/.cache/projection-mapper-models'
export const shots = packaged ? mkdtempSync(join(tmpdir(), 'pm-e2e-shots-')) : 'docs/screenshots'
mkdirSync(shots, { recursive: true })

export const OFFLINE = '--host-resolver-rules=MAP * ~NOTFOUND'

/** The wall in the test photo is 1600 by 1200. */
const PHOTO = { width: 1600, height: 1200 }

export class Session {
  started = Date.now()
  userData = mkdtempSync(join(tmpdir(), 'pm-e2e-'))
  work = mkdtempSync(join(tmpdir(), 'pm-e2e-files-'))
  project = join(this.work, 'My wall.pmap')
  problems = []

  constructor() {
    if (existsSync(cache)) cpSync(cache, join(this.userData, 'models'), { recursive: true })
  }

  ok(what) {
    console.log(`  ok ${what} (${((Date.now() - this.started) / 1000).toFixed(1)}s)`)
  }

  async launch(...extra) {
    const args = [...(packaged ? [] : ['.']), `--user-data-dir=${this.userData}`, ...extra]
    this.app = await _electron.launch({ executablePath, args })
    this.page = await this.app.firstWindow()
    this.page.setDefaultTimeout(15000)
    this.watch(this.page)
    await this.page.getByRole('heading', { level: 1 }).or(this.page.locator('.workspace')).first().waitFor()
    return this.page
  }

  watch(page) {
    page.on('pageerror', (e) => this.problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && this.problems.push(m.text()))
  }

  /** What the next open and save dialogs answer. */
  dialogs(openPath) {
    return this.app.evaluate(
      ({ dialog }, [openPath, savePath]) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [openPath] })
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: savePath })
      },
      [openPath, this.project]
    )
  }

  menu(label) {
    return this.app.evaluate(({ Menu }, label) => {
      for (const top of Menu.getApplicationMenu().items) top.submenu?.items.find((i) => i.label === label)?.click()
    }, label)
  }

  async save() {
    rmSync(this.project, { force: true })
    await this.menu('Save')
    for (let i = 0; i < 100 && !existsSync(this.project); i++) await this.page.waitForTimeout(50)
    return JSON.parse(readFileSync(this.project, 'utf8'))
  }

  async onPhoto(x, y) {
    const box = await this.page.locator('.mask-surface').boundingBox()
    return [box.x + (x / PHOTO.width) * box.width, box.y + (y / PHOTO.height) * box.height]
  }

  async clickPhoto(x, y) {
    const at = await this.onPhoto(x, y)
    await this.page.mouse.move(...at)
    await this.page.mouse.click(...at)
  }

  async drag(from, to) {
    const { mouse } = this.page
    await mouse.move(...from)
    await mouse.down()
    await mouse.move(...to, { steps: 6 })
    await mouse.up()
    await this.page.waitForTimeout(150)
  }

  async dragPhoto(from, to) {
    await this.drag(await this.onPhoto(...from), await this.onPhoto(...to))
  }

  /** Drops files on the window, or only drags them over it. `x` is a share of the window's width. */
  async dropFiles(paths, { x = 0.25, type = 'drop', on = '.app' } = {}) {
    await this.page.evaluate(() =>
      document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: 'e2e', multiple: true }))
    )
    await this.page.locator('#e2e').setInputFiles(paths)
    await this.page.evaluate(
      ({ x, type, on }) => {
        const input = document.querySelector('#e2e')
        const dataTransfer = new DataTransfer()
        for (const f of input.files) dataTransfer.items.add(f)
        const init = { bubbles: true, cancelable: true, clientX: x * innerWidth, clientY: 300, dataTransfer }
        document.querySelector(on).dispatchEvent(new DragEvent(type, init))
        input.remove()
      },
      { x, type, on }
    )
  }

  async openPreview() {
    const opened = this.app.waitForEvent('window')
    await this.page.getByRole('button', { name: 'Open preview window' }).click()
    const projector = await opened
    this.watch(projector)
    return projector
  }

  write(name, base64) {
    const path = join(this.work, name)
    writeFileSync(path, Buffer.from(base64, 'base64'))
    return path
  }

  /** Runs a test, reports, and cleans up. */
  async run(test) {
    try {
      await test(this)
      console.log('all passed')
    } catch (e) {
      console.error('problems:', this.problems)
      await this.page?.screenshot({ path: join(this.work, 'failure.png') }).catch(() => {})
      console.error('screenshot:', join(this.work, 'failure.png'))
      console.error(e)
      process.exitCode = 1
    } finally {
      await this.app?.close().catch(() => {})
      rmSync(this.userData, { recursive: true, force: true })
      if (!process.exitCode) rmSync(this.work, { recursive: true, force: true })
    }
  }
}

/** Share of canvas pixels close to a color, and the canvas size. */
export const colorShare = (page, [r, g, b], canvas = 'canvas') =>
  page.locator(canvas).evaluate(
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

/** Width over height of the area a color covers. */
export const colorProportions = (page, [r, g, b]) =>
  page.locator('canvas').evaluate(
    (c, [r, g, b]) => {
      const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
      ctx.drawImage(c, 0, 0)
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      let [left, top, right, bottom] = [c.width, c.height, 0, 0]
      for (let i = 0; i < d.length; i += 4) {
        if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) >= 30) continue
        const x = (i / 4) % c.width
        const y = Math.floor(i / 4 / c.width)
        left = Math.min(left, x), right = Math.max(right, x + 1), top = Math.min(top, y), bottom = Math.max(bottom, y + 1)
      }
      return (right - left) / (bottom - top)
    },
    [r, g, b]
  )

export const solidPicture = (page, color) =>
  page.evaluate((color) => {
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 300
    const x = c.getContext('2d')
    x.fillStyle = color
    x.fillRect(0, 0, 400, 300)
    return c.toDataURL('image/png').split(',')[1]
  }, color)

/** Two seconds: blue, then yellow. */
export const recordVideo = (page) =>
  page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 360
    const x = c.getContext('2d')
    const recorder = new MediaRecorder(c.captureStream(30), { mimeType: 'video/mp4;codecs=avc1.42E01E' })
    const parts = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    const stopped = new Promise((r) => (recorder.onstop = r))
    const begin = performance.now()
    recorder.start()
    await new Promise((done) => {
      const paint = () => {
        const t = performance.now() - begin
        x.fillStyle = t < 1000 ? '#0000ff' : '#ffff00'
        x.fillRect(0, 0, 640, 360)
        if (t < 2000) requestAnimationFrame(paint)
        else done()
      }
      paint()
    })
    recorder.stop()
    await stopped
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
    return bytes.toBase64()
  })

export const drawPhoto = (page) =>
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

/** A wall with one mask, open in the Content step, and what tests of that step need. */
export async function contentStage(s, draw = drawPhoto) {
  const page = await s.launch(OFFLINE)
  await s.dialogs(s.write('Guitar.png', await draw(page)))
  await page.getByRole('button', { name: 'Choose photo…' }).click()
  await page.locator('.mask-surface').waitFor()
  await page.getByRole('button', { name: 'Shape' }).click()
  for (const [x, y] of [[200, 150], [1400, 150], [1400, 900], [200, 900], [200, 150]]) await s.clickPhoto(x, y)
  await page.getByRole('button', { name: 'Next: align it' }).click()
  await page.getByRole('button', { name: 'Next: add content' }).click()
  const projector = await s.openPreview()
  await projector.locator('canvas').waitFor()
  const share = (color, on = projector) => colorShare(on, color)
  return {
    page,
    projector,
    share,
    clips: page.locator('.clip'),
    items: async (mask = 0) => (await s.save()).masks[mask].items,
    /** Waits until a color is on the projector. */
    async shows(color, what, enough = 0.02) {
      let now = 0
      for (const end = Date.now() + 8000; Date.now() < end && now < enough; ) {
        now = await share(color)
        if (now < enough) await projector.waitForTimeout(50)
      }
      if (now < enough) throw new Error(`${what} is not on the projector (${now})`)
    },
    async add(where, kind) {
      await page.locator('.add-clip').getByRole('button', { name: where }).click()
      await page.locator('.kinds').getByRole('button', { name: kind }).click()
    },
    async center(locator) {
      const b = await locator.boundingBox()
      return [b.x + b.width / 2, b.y + b.height / 2]
    },
    /** A MOV of two seconds: blue, then yellow. */
    async video() {
      const path = join(s.work, 'Clip 1.mov')
      const recorded = s.write('recorded.mp4', await recordVideo(page))
      execFileSync('/usr/bin/avconvert', ['--preset', 'PresetHighestQuality', '--source', recorded, '--output', path], { stdio: 'ignore' })
      return path
    }
  }
}

export const RED = [255, 0, 0]
export const GREEN = [0, 255, 0]
export const BLUE = [0, 0, 255]
export const YELLOW = [255, 255, 0]
