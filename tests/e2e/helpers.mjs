// Shared by the end-to-end tests: starts the built app and drives it the way a person would.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  async dropFiles(paths, { x = 0.25, type = 'drop' } = {}) {
    await this.page.evaluate(() =>
      document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: 'e2e', multiple: true }))
    )
    await this.page.locator('#e2e').setInputFiles(paths)
    await this.page.evaluate(
      ({ x, type }) => {
        const input = document.querySelector('#e2e')
        const dataTransfer = new DataTransfer()
        for (const f of input.files) dataTransfer.items.add(f)
        const init = { bubbles: true, cancelable: true, clientX: x * innerWidth, clientY: 300, dataTransfer }
        document.querySelector('.app').dispatchEvent(new DragEvent(type, init))
        input.remove()
      },
      { x, type }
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
