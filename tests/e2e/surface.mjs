// Effects that follow the shape of the object.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { OFFLINE, Session, drawPhoto, recordVideo, shots, solidPicture } from './helpers.mjs'

/** How much a canvas differs from the last time this was asked, 0 to 255. */
const change = (page) =>
  page.locator('canvas').first().evaluate((c) => {
    const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
    ctx.drawImage(c, 0, 0)
    const now = ctx.getImageData(0, 0, c.width, c.height).data
    const { before } = window
    window.before = now
    return before && now.reduce((sum, v, i) => sum + Math.abs(v - before[i]), 0) / now.length
  })

const stripes = (page) =>
  page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 600 })
    const x = c.getContext('2d')
    x.fillRect(0, 0, 600, 600)
    x.fillStyle = '#ffffff'
    for (let y = 0; y < 600; y += 40) x.fillRect(0, y, 600, 20)
    return c.toDataURL('image/png').split(',')[1]
  })

/** How bright the lit part of a canvas is, and how much that differs from spot to spot. */
const light = (page, canvas) =>
  page.locator(canvas).first().evaluate((c) => {
    const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
    ctx.drawImage(c, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    const lit = []
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] + d[i + 1] + d[i + 2] > 9) lit.push((d[i] + d[i + 1] + d[i + 2]) / 3)
    const mean = lit.reduce((a, b) => a + b, 0) / lit.length
    return { share: lit.length / (d.length / 4), mean, spread: Math.sqrt(lit.reduce((a, b) => a + (b - mean) ** 2, 0) / lit.length) }
  })

await new Session().run(async (s) => {
  let page = await s.launch()
  const maps = () => page.locator('.relief-view canvas')
  const slider = (name) => page.getByRole('slider', { name })
  await s.dialogs(s.write('Guitar.png', await drawPhoto(page)))
  await page.getByRole('button', { name: 'Choose photo…' }).click()
  await page.locator('.mask-surface').waitFor()
  await page.waitForFunction(() => ![...document.querySelectorAll('.tool')].some((b) => b.disabled), null, { timeout: 180000 })
  await s.clickPhoto(600, 940)
  await page.waitForFunction(() => document.querySelectorAll('.click').length === 1 && !document.querySelector('.mask-surface.busy'), null, { timeout: 60000 })
  await page.getByRole('navigation').getByRole('button', { name: /Content/ }).click()
  const projector = await s.openPreview()

  await page.locator('.tile', { hasText: 'Contours' }).click()
  await maps().nth(1).waitFor({ timeout: 180000 })
  const depth = await light(page, '.relief-view canvas')
  assert.ok(depth.share > 0.02 && depth.spread > 20, `the depth map is empty or even: ${JSON.stringify(depth)}`)
  await projector.waitForTimeout(400)
  const lines = await light(projector, 'canvas')
  assert.ok(lines.share > 0.01 && lines.spread > 20, `no lines on the projector: ${JSON.stringify(lines)}`)
  await page.screenshot({ path: `${shots}/10-surface.png` })
  await projector.screenshot({ path: `${shots}/11-projector-surface.png` })
  s.ok('an effect made from the shape reads the photo and shows on the projector')

  await page.locator('.tile', { hasText: 'Grid' }).click()
  await maps().first().waitFor({ state: 'detached' })
  assert.equal(await slider('Follow the surface').inputValue(), '0')
  await slider('Follow the surface').fill('60')
  await maps().first().waitFor()
  assert.equal((await s.save()).masks[0].items[0].content.relief, 60)
  await page.locator('.tile', { hasText: 'Chrome' }).click()
  assert.equal(await slider('Relief').inputValue(), '50')
  s.ok('any effect can follow the surface')

  const fingerprint = () => maps().first().evaluate((c) => c.toDataURL())
  const before = await fingerprint()
  await page.getByRole('navigation').getByRole('button', { name: /Mask/ }).click()
  await page.getByRole('button', { name: 'Eraser' }).click()
  await s.dragPhoto([420, 1000], [780, 1000])
  await page.getByRole('navigation').getByRole('button', { name: /Content/ }).click()
  await page.locator('.clip-main').first().click()
  for (let i = 0; i < 100 && (await fingerprint()) === before; i++) await page.waitForTimeout(50)
  assert.notEqual(await fingerprint(), before)
  s.ok('changing the mask reads the shape again')

  const saved = await s.save()
  assert.equal(saved.version, 13)
  assert.deepEqual(s.problems, [])
  await s.app.close()
  page = await s.launch(OFFLINE)
  await page.locator('.projector').waitFor()
  await page.locator('.clip-main').first().click()
  await maps().first().waitFor({ timeout: 60000 })
  s.ok('after a restart without a network the shape is read again')

  const old = JSON.parse(readFileSync(s.project, 'utf8'))
  old.version = 4
  delete old.groups
  for (const m of old.masks) for (const added of ['part', 'follows', 'group']) delete m[added]
  const oldPath = join(s.work, 'Old.pmap')
  writeFileSync(oldPath, JSON.stringify(old))
  await s.dialogs(oldPath)
  // Unsaved work would bring up a question first.
  await s.save()
  await s.menu('Open…')
  await page.locator('header strong', { hasText: 'Old' }).waitFor()
  s.project = oldPath
  const reopened = await s.save()
  assert.equal(reopened.version, 13)
  assert.deepEqual(reopened.masks[0].items, old.masks[0].items)
  assert.deepEqual(s.problems, [])
  s.ok('a project from the previous version opens')

  const wall = await s.openPreview()
  const shown = () => s.save().then((d) => d.masks[0].items.at(-1).content)
  const set = async (name, value) => {
    await slider(name).fill(String(value))
    await wall.waitForTimeout(200)
  }
  await s.dialogs(s.write('Stripes.png', await stripes(page)))
  await page.locator('.add-clip').getByRole('button', { name: 'On top' }).click()
  await page.locator('.kinds').getByRole('button', { name: 'Image' }).click()
  await slider('Follow the surface').waitFor()
  assert.equal(await slider('Follow the surface').inputValue(), '0')
  assert.equal(await maps().count(), 0)
  // On top, a picture starts at half the size, with the effect below around it.
  await page.getByRole('button', { name: 'Fill the mask' }).click()
  await wall.waitForTimeout(300)
  await change(wall)
  // Along the edge a little of the moving effect below shows through.
  assert.ok((await change(wall)) < 0.1, 'the picture does not stand still')
  await set('Follow the surface', 80)
  await maps().first().waitFor()
  await wall.waitForTimeout(200)
  const bent = await change(wall)
  assert.ok(bent > 1, `the picture did not bend: ${bent}`)
  await set('Follow the surface', 0)
  await change(wall)
  await set('Light and shadow', 80)
  const lighting = await change(wall)
  // Most of the frame is black, which counts as unchanged.
  assert.ok(lighting > 0.3, `the picture is not lit: ${lighting}`)
  await set('Follow the surface', 100)

  await s.dialogs(s.write('White.png', await solidPicture(page, '#ffffff')))
  await page.getByRole('button', { name: 'Choose another image…' }).click()
  await page.locator('.file-name', { hasText: 'White' }).waitFor()
  assert.deepEqual([(await shown()).relief, (await shown()).shade], [100, 80])
  await set('Light and shadow', 0)
  const even = await light(wall, 'canvas')
  await set('Follow the surface', 0)
  const still = await light(wall, 'canvas')
  assert.ok(still.mean > 250, `the white picture is not white: ${JSON.stringify(still)}`)
  assert.ok(Math.abs(even.share - still.share) < 1e-3 && Math.abs(even.mean - still.mean) < 0.5, `bending left gaps: ${JSON.stringify([even, still])}`)
  s.ok('an image bends to the surface without gaps, is lit by its shape, and passes that on to its replacement')

  await s.dropFiles([s.write('Clip.mp4', await recordVideo(page))])
  await page.locator('.file-name', { hasText: 'Clip' }).waitFor()
  await wall.waitForTimeout(500)
  const plain = await light(wall, 'canvas')
  await set('Light and shadow', 100)
  await maps().first().waitFor()
  const lit = await light(wall, 'canvas')
  assert.ok(lit.spread > plain.spread + 5, `the video is not lit: ${JSON.stringify([plain, lit])}`)
  assert.equal((await shown()).kind, 'video')
  assert.deepEqual(s.problems, [])
  s.ok('a video follows the surface as well')
})
