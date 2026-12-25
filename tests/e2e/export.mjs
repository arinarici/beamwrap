// Masks saved as an SVG, and brought back.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { OFFLINE, Session, drawPhoto } from './helpers.mjs'

/** The test photo as a camera would save it: larger than the copy the app works with. */
const enlarge = (page, photo) =>
  page.evaluate(async (photo) => {
    const small = await createImageBitmap(new Blob([Uint8Array.fromBase64(photo)]))
    const c = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 })
    c.getContext('2d').drawImage(small, 0, 0, 4000, 3000)
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]
  }, photo)

/** Gives the page a way to draw an SVG at its own size. */
const teachDrawing = (page) =>
  page.evaluate(() => {
    window.drawSvg = async (text) => {
      const image = new Image()
      image.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
      await image.decode()
      const [w, h] = [image.naturalWidth, image.naturalHeight]
      const x = new OffscreenCanvas(w, h).getContext('2d')
      x.drawImage(image, 0, 0)
      const { data } = x.getImageData(0, 0, w, h)
      return { size: [w, h], alpha: Uint8Array.from({ length: w * h }, (_, i) => data[i * 4 + 3]) }
    }
  })

await new Session().run(async (s) => {
  const page = await s.launch(OFFLINE)
  await teachDrawing(page)
  const svgPath = join(s.work, 'Out.svg')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const settle = () => page.waitForTimeout(250)
  const toast = page.locator('.toast.calm')
  const alert = page.locator('.toast[role=alert]')
  /** Where the next save goes. */
  const saveTo = (path) => s.app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async (_win, options) => ((globalThis.asked = options.defaultPath), path ? { canceled: false, filePath: path } : { canceled: true })
  }, path)
  const exported = async () => {
    await saveTo(svgPath)
    await button('Export SVG…').click()
    await toast.waitFor()
    const said = await toast.innerText()
    await button('Dismiss').click()
    await saveTo(s.project)
    return { said, text: readFileSync(svgPath, 'utf8') }
  }
  const project = async () => {
    await saveTo(s.project)
    return s.save()
  }

  await s.dialogs(s.write('Guitar.jpg', await enlarge(page, await drawPhoto(page))))
  await button('Choose photo…').click()
  await page.locator('.mask-surface').waitFor()
  assert.equal(await button('Export SVG…').count(), 0, 'there is nothing to export yet')
  const start = await project()
  assert.deepEqual(start.photo.file, { width: 4000, height: 3000 })

  // A rectangle, a circle next to it, and a mask painted by hand with a hole in it.
  await button('Shape').click()
  await button('Rectangle').click()
  await s.dragPhoto([100, 100], [500, 400])
  await button('New mask').click()
  await button('Circle').click()
  await s.dragPhoto([700, 100], [1000, 400])
  await page.keyboard.press('Escape')
  await button('New mask').click()
  await button('Brush').click()
  await page.getByRole('slider', { name: 'Brush size' }).fill('150')
  for (const [from, to] of [[[300, 650], [900, 650]], [[900, 650], [900, 950]], [[900, 950], [300, 950]], [[300, 950], [300, 650]]]) await s.dragPhoto(from, to)
  await settle()
  const drawn = await project()
  assert.equal(drawn.masks.length, 3)

  const { said, text } = await exported()
  assert.match(said, /Saved 3 masks as a drawing of 4000 × 3000 pixels\./)
  assert.equal(await s.app.evaluate(() => globalThis.asked), 'Guitar masks.svg')
  assert.ok(text.includes('width="4000" height="3000" viewBox="0 0 4000 3000"'))
  s.ok('masks are saved as a drawing the size of the photo\u2019s file')

  // Another program draws it over the full-size photo: it has to cover what was drawn here.
  const spots = await page.evaluate(
    async (text) => {
      const { size, alpha } = await window.drawSvg(text)
      // In pixels of the 1600 by 1200 test photo.
      const on = ([x, y]) => alpha[Math.round(y * 2.5) * 4000 + Math.round(x * 2.5)] > 0
      return {
        size,
        inside: [[110, 110], [490, 390], [850, 250], [710, 250], [300, 650], [900, 950], [600, 700]].map(on),
        outside: [[90, 110], [510, 390], [710, 110], [990, 390], [600, 800], [1100, 800]].map(on)
      }
    },
    text
  )
  assert.deepEqual(spots, { size: [4000, 3000], inside: Array(7).fill(true), outside: Array(6).fill(false) })
  s.ok('other programs draw it exactly over the photo, holes included')

  await page.keyboard.press('Escape')
  await s.dropFiles([svgPath])
  await toast.waitFor()
  await button('Dismiss').click()
  const back = (await project()).masks
  assert.equal(back.length, 6)
  for (const i of [0, 1])
    for (const [k, p] of back[i].shapes[0].points.entries()) {
      const q = back[i + 3].shapes[0].points[k]
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 0.05 && !p.out === !q.out, `a point moved: ${JSON.stringify([p, q])}`)
    }
  assert.ok(back[5].shapes[0].points.length < 120, `the painted mask has ${back[5].shapes[0].points.length} points`)
  s.ok('back in the app, shapes keep their points and curves')

  // Without the masks it came from, the same drawing comes out again.
  for (const name of ['Mask 3', 'Mask 2', 'Mask 1'])
    await page.locator('.mask-list li', { hasText: new RegExp(`^${name}$`) }).getByRole('button', { name: 'Delete mask' }).click()
  await settle()
  const again = await exported()
  assert.match(again.text, /<title>Out<\/title>/)
  const off = await page.evaluate(
    async ([a, b]) => {
      const [one, two] = [await window.drawSvg(a), await window.drawSvg(b)]
      let [differ, filled] = [0, 0]
      for (let i = 0; i < one.alpha.length; i++) {
        if (one.alpha[i] > 60) filled++
        if (one.alpha[i] > 60 !== two.alpha[i] > 60) differ++
      }
      return differ / filled
    },
    [text, again.text]
  )
  assert.ok(off < 0.005, `${(off * 100).toFixed(2)}% of the masks changed on the way`)
  s.ok('exported, imported and exported again, the masks are the same')

  await page.locator('.mask-list').getByRole('button', { name: 'Show the masks in Out' }).click()
  await page.locator('.mask-list li.inside').first().getByRole('button', { name: 'Hide mask' }).click()
  const fewer = await exported()
  assert.match(fewer.said, /Saved 2 masks .* 1 hidden mask was left out\./)
  assert.equal(fewer.text.match(/<path /g).length, 2)
  await page.locator('.mask-list').getByRole('button', { name: 'Hide all of these masks' }).click()
  await button('Export SVG…').click()
  assert.match(await alert.innerText(), /no mask to export/)
  await button('Dismiss').click()
  await page.locator('.mask-list').getByRole('button', { name: 'Show all of these masks' }).click()
  s.ok('hidden masks are left out')

  await saveTo(null)
  await button('Export SVG…').click()
  await settle()
  assert.equal(await page.locator('.toast').count(), 0, 'cancelling says something was saved')
  await saveTo(join(s.work, 'missing', 'Out.svg'))
  await button('Export SVG…').click()
  assert.match(await alert.innerText(), /could not be saved/)
  await button('Dismiss').click()
  s.ok('cancelling does nothing, and a failure is reported')

  // A project from the version before does not know how large the photo's file was.
  const old = await project()
  old.version = 14
  delete old.photo.file
  const oldPath = join(s.work, 'Old.pmap')
  writeFileSync(oldPath, JSON.stringify(old))
  await s.dialogs(oldPath)
  await s.menu('Open…')
  await page.locator('header strong', { hasText: 'Old' }).waitFor()
  await page.getByRole('navigation').getByRole('button', { name: /Mask/ }).click()
  const small = await exported()
  assert.match(small.said, /1920 × 1440 pixels\. This project was started in an older version/)
  assert.deepEqual(s.problems.filter((p) => !p.includes('ENOENT')), [])
  s.ok('a project from the previous version opens, and says that the size is not known')
})
