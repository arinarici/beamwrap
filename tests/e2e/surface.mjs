// Effects that follow the shape of the object.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { OFFLINE, Session, drawPhoto, shots } from './helpers.mjs'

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
  assert.equal(saved.version, 10)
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
  assert.equal(reopened.version, 10)
  assert.deepEqual(reopened.masks[0].items, old.masks[0].items)
  assert.deepEqual(s.problems, [])
  s.ok('a project from the previous version opens')
})
