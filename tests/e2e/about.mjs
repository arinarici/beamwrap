// The About window: version, creator, and updates from a made-up GitHub.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { OFFLINE, Session, cache, contentStage } from './helpers.mjs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

await new Session().run(async (s) => {
  // Without the models, so that their download is tried as well.
  rmSync(join(s.userData, 'models'), { recursive: true, force: true })
  let page = await s.launch(OFFLINE)
  const dialog = page.locator('.about-dialog')
  const says = (text) => dialog.getByRole('status').filter({ hasText: text }).waitFor()

  await page.getByRole('button', { name: 'About this app' }).click()
  await dialog.getByText(`Version ${version}`).waitFor()
  await dialog.getByText(/^Made by ./).waitFor()
  assert.ok(await dialog.locator('img').evaluate((i) => i.complete && i.naturalWidth > 0), 'the icon is missing')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await s.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items.find((i) => i.label.startsWith('About')).click())
  await dialog.waitFor()
  s.ok('the version and the creator are shown, from the first step and from the menu')

  await dialog.getByRole('button', { name: 'Check for updates' }).click()
  await says('GitHub could not be reached')
  s.ok('without internet it says so')

  // A GitHub of our own. Nothing leaves this Mac.
  const installer = Buffer.alloc(3e6, 7)
  const digest = `sha256:${createHash('sha256').update(installer).digest('hex')}`
  await s.app.evaluate(
    ({ app, net, shell }, [downloads, models]) => {
      const { readFileSync } = process.getBuiltinModule('node:fs')
      app.setPath('downloads', downloads)
      globalThis.asked = []
      globalThis.opened = []
      const real = net.fetch.bind(net)
      net.fetch = async (url, options) => {
        if (!String(url).startsWith('https://')) return real(url, options)
        globalThis.asked.push(String(url))
        if (String(url).startsWith('https://api.github.com/')) return globalThis.release ? Response.json(globalThis.release) : new Response(null, { status: 404 })
        if (String(url).startsWith('https://huggingface.co/')) {
          const [, id, path] = /huggingface\.co\/([^/]+\/[^/]+)\/resolve\/[^/]+\/(.+)$/.exec(url)
          return new Response(readFileSync(`${models}/${id}/${path}`))
        }
        return new Response(new Uint8Array(3e6).fill(globalThis.damaged ? 8 : 7))
      }
      shell.openPath = async (path) => (globalThis.opened.push(path), '')
    },
    [s.work, join(process.cwd(), cache)]
  )
  const publish = (release) => s.app.evaluate((_, r) => void (globalThis.release = r), release)
  const check = () => dialog.getByRole('button', { name: 'Check for updates' }).click()
  const name = 'App-99.0.0-arm64.dmg'

  await check()
  await says('There is no published version yet.')
  const [asked] = await s.app.evaluate(() => globalThis.asked)
  const repo = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/releases\/latest$/.exec(asked)[1]
  await publish({ tag_name: `v${version}`, assets: [] })
  await check()
  await says('This is the latest version.')
  s.ok('it knows when nothing is newer')

  const asset = { name, size: installer.length, digest, browser_download_url: `https://github.com/${repo}/releases/download/v99.0.0/${name}` }
  await publish({ tag_name: 'v99.0.0', assets: process.arch === 'arm64' ? [asset] : [{ ...asset, name: name.replace('arm64', process.arch) }] })
  await s.app.evaluate(() => void (globalThis.damaged = true))
  await check()
  await says('Version 99.0.0 is available.')
  await dialog.getByRole('button', { name: 'Download it' }).click()
  await says('could not be downloaded')
  assert.ok(!readdirSync(s.work).some((f) => f.includes('99.0.0')), 'a damaged download was kept')
  assert.deepEqual(await s.app.evaluate(() => globalThis.opened), [])
  s.ok('a damaged download is thrown away')

  await s.app.evaluate(() => void (globalThis.damaged = false))
  await check()
  await dialog.getByRole('button', { name: 'Download it' }).click()
  await says('Version 99.0.0 is open in Finder.')
  const [opened] = await s.app.evaluate(() => globalThis.opened)
  assert.ok(opened.startsWith(s.work) && readFileSync(opened).equals(installer))
  s.ok('a new version is downloaded and opened')
  await page.keyboard.press('Escape')

  if (existsSync(cache)) {
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.locator('.model-bar').waitFor({ state: 'detached', timeout: 60000 })
    const models = readdirSync(join(s.userData, 'models'), { recursive: true }).map(String)
    assert.equal(models.filter((f) => f.endsWith('.onnx')).length, 3)
    assert.ok(!models.some((f) => f.endsWith('.part')))
    s.ok('the AI models are still downloaded and checked')
  }
})

await new Session().run(async (s) => {
  const { page, items } = await contentStage(s)
  await page.locator('.tile', { hasText: 'Grid' }).click()
  assert.equal((await items()).length, 1)
  await s.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items.find((i) => i.label.startsWith('About')).click())
  await page.locator('.about-dialog').waitFor()
  const mode = () => page.locator('.mode [aria-pressed="true"]').innerText()
  const before = await mode()
  for (const key of ['Delete', 'Backspace', ' ']) await page.keyboard.press(key)
  await page.waitForTimeout(150)
  assert.equal(await mode(), before, 'Space reached what is behind the window')
  await page.keyboard.press('Escape')
  await page.locator('.about-dialog').waitFor({ state: 'detached' })
  assert.equal((await items()).length, 1, 'Delete reached what is behind the window')
  await page.getByRole('button', { name: 'Add your own…' }).click()
  await page.locator('.shader-dialog').waitFor()
  await page.locator('.shader-dialog').getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Delete')
  await page.keyboard.press(' ')
  await page.locator('.shader-dialog').waitFor({ state: 'detached' })
  assert.equal(await mode(), before)
  assert.equal((await items()).length, 1, 'Delete reached what is behind the effect window')
  s.ok('keys pressed in a window leave the show behind it alone')
})
