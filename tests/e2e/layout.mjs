// Several things at once: layers, moving, resizing and turning pictures, splitting, dropping, and coming back.
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { BLUE, GREEN, OFFLINE, RED, Session, YELLOW, colorProportions, colorShare, contentStage, shots, solidPicture } from './helpers.mjs'

await new Session().run(async (s) => {
  const stage = await contentStage(s)
  const { projector, clips, items, share, shows, add, center } = stage
  let { page } = stage
  const red = s.write('Red.png', await solidPicture(page, '#ff0000'))
  const green = s.write('Green.png', await solidPicture(page, '#00ff00'))
  const blue = s.write('Blue.png', await solidPicture(page, '#0000ff'))
  const video = await stage.video()

  // ---- Layers and layout ----

  await page.locator('.tile', { hasText: 'Grid' }).click()
  await s.dialogs(green)
  await add('On top', 'Image')
  await page.locator('.picture-outline').waitFor()
  assert.deepEqual((await items()).map((i) => i.layer), [0, 1])
  await page.waitForTimeout(150)
  const small = await share(GREEN)
  assert.ok(small > 0.02, 'the picture on top is not shown')
  const black = await share([0, 0, 0])
  assert.ok(black < 0.95, 'the effect below is hidden')

  const preview = await page.locator('.projector').boundingBox()
  const middle = [preview.x + preview.width / 2, preview.y + (preview.height * 525) / 1200]
  await s.drag(middle, [middle[0] + 70, middle[1] + 30])
  const moved = (await items())[1].content.place
  assert.ok(moved.x > 0.05 && moved.y > 0.02 && moved.zoom === 0.5, JSON.stringify(moved))
  const corner = await center(page.locator('[data-corner="2"]'))
  await s.drag(corner, [corner[0] + 60, corner[1] + 45])
  const grown = (await items())[1].content.place
  assert.ok(grown.zoom > 0.55, JSON.stringify(grown))
  await page.waitForTimeout(100)
  assert.ok((await share(GREEN)) > small * 1.1, 'the projector does not show the new size')
  await page.keyboard.press('ArrowRight')
  assert.ok(Math.abs((await items())[1].content.place.x - grown.x - 0.001) < 1e-9)
  for (let i = 0; i < 3; i++) await s.menu('Undo')
  await page.waitForTimeout(100)
  assert.deepEqual((await items())[1].content.place, { x: 0, y: 0, zoom: 0.5 })
  await page.mouse.move(...middle)
  await page.mouse.wheel(0, -100)
  await page.waitForTimeout(150)
  const scrolled = (await items())[1].content.place
  assert.ok(scrolled.zoom > 0.55 && scrolled.x === 0, JSON.stringify(scrolled))
  await s.menu('Undo')
  await page.waitForTimeout(100)
  s.ok('a picture on top can be moved, resized, nudged and scrolled bigger; each is one undo step')

  const size = await share(GREEN)
  const turn = await center(page.locator('[data-turn]'))
  const far = middle[1] - turn[1]
  assert.ok(far > 40 && Math.abs(turn[0] - middle[0]) < 3, `the turn handle is at ${turn}, the middle at ${middle}`)
  await s.drag(turn, [middle[0] + far, middle[1] + 4])
  assert.deepEqual((await items())[1].content.place, { x: 0, y: 0, zoom: 0.5, turn: 90 })
  await page.waitForTimeout(150)
  assert.ok(Math.abs((await colorProportions(projector, GREEN)) - 0.75) < 0.02, 'the picture does not stand on its side')
  await page.getByRole('slider', { name: 'Turn' }).fill('30')
  await page.waitForTimeout(150)
  assert.ok(Math.abs((await share(GREEN)) / size - 1) < 0.03, 'turning changed the size')
  await page.screenshot({ path: `${shots}/8-layers.png` })
  await page.getByRole('button', { name: 'Fill the mask' }).click()
  await page.waitForTimeout(150)
  assert.equal((await items())[1].content.place.turn, 30)
  assert.ok((await share(GREEN)) > size * 3.9, 'a turned picture leaves part of the mask empty')
  for (let i = 0; i < 3; i++) await s.menu('Undo')
  await page.waitForTimeout(100)
  assert.deepEqual((await items())[1].content.place, { x: 0, y: 0, zoom: 0.5 })
  s.ok('a picture can be turned by its handle or the slider, and still fills the mask if it should')

  await page.locator('.raise:not(:disabled)').click()
  await page.waitForTimeout(100)
  assert.deepEqual((await items()).map((i) => [i.content.kind, i.layer]), [['effect', 1], ['image', 0]])
  s.ok('rows can change places')

  await page.keyboard.press('Escape')
  while (await clips.count()) {
    await clips.first().locator('.clip-remove').click()
    await page.waitForTimeout(60)
  }
  await s.dropFiles([red, green, blue], { x: 0.8 })
  await clips.nth(2).waitFor()
  await page.waitForTimeout(300)
  const together = await items()
  assert.deepEqual(together.map((i) => i.layer), [0, 1, 2])
  const shares = await Promise.all([RED, GREEN, BLUE].map((c) => share(c)))
  assert.ok(Math.min(...shares) > 0.02 && Math.max(...shares) < Math.min(...shares) * 1.05, `side by side: ${shares}`)
  await s.dropFiles([red], { x: 0.2 })
  await clips.nth(3).waitFor()
  const row = (await items()).filter((i) => i.layer === 2)
  assert.deepEqual(row[1].content.place, row[0].content.place)
  await s.menu('Undo')
  await page.waitForTimeout(100)
  s.ok('several dropped pictures show side by side, all the same size, and the next one takes over the place')

  await page.getByRole('button', { name: 'Split this mask' }).click()
  await page.getByRole('menuitemradio', { name: 'Four' }).click()
  await page.waitForTimeout(300)
  // The file has the masks from the back to the front, the list the other way round.
  const parts = (await s.save()).masks.toReversed()
  assert.deepEqual(await page.locator('.mask-list li').allInnerTexts(), ['Mask 1.1', 'Mask 1.2', 'Mask 1.3', 'Mask 1.4'])
  assert.deepEqual(parts.map((m) => m.items.length), [3, 0, 0, 0])
  await page.getByRole('heading', { name: 'Mask 1.2 shows' }).waitFor()
  assert.ok(parts.every((m) => m.shapes[0].points.length === 4))
  const p = parts[3].shapes[0].points
  assert.ok(Math.hypot(p[0].x - 800, p[0].y - 525) < 4 && Math.hypot(p[2].x - 1400, p[2].y - 900) < 4, JSON.stringify(p))
  await s.dialogs(video)
  await page.locator('.mask-list').getByRole('button', { name: 'Mask 1.4' }).click()
  await page.locator('.kinds').getByRole('button', { name: 'Video' }).click()
  await shows(YELLOW, 'the video in the last part')
  await page.screenshot({ path: `${shots}/9-split.png` })
  s.ok('a mask splits into parts with their own content')

  await page.getByRole('button', { name: 'Split this mask' }).click()
  await page.getByRole('menuitemradio', { name: 'Two stacked' }).click()
  await page.waitForTimeout(300)
  const colors = (await s.save()).masks.map((m) => m.color)
  assert.equal(new Set(colors).size, 5, `two parts share a color: ${colors}`)
  const mergeBack = async (into) => {
    await page.getByRole('button', { name: 'Split this mask' }).click()
    await page.getByRole('menuitemradio', { name: `Merge back into ${into}`, exact: true }).click()
    await page.waitForTimeout(300)
    return (await s.save()).masks.toReversed()
  }
  const four = await mergeBack('Mask 1.4')
  assert.deepEqual(four.map((m) => m.name), ['Mask 1.1', 'Mask 1.2', 'Mask 1.3', 'Mask 1.4'])
  assert.deepEqual(four[3].shapes[0].points, parts[3].shapes[0].points)
  assert.deepEqual(four[3].items.map((i) => i.content.kind), ['video'], 'merging from an empty part lost the content')
  s.ok('parts split again get colors of their own, and merge back')

  // ---- Dropping ----

  const overlay = page.locator('.drop-overlay')
  await s.dropFiles([red], { type: 'dragover', x: 0.8 })
  await overlay.getByText('Show it on top').waitFor()
  await overlay.waitFor({ state: 'hidden', timeout: 2000 })
  s.ok('the drop screen goes away when a drag leaves without dropping')

  await s.dropFiles([red], { x: 0.2 })
  await clips.nth(1).waitFor()
  const dropped = await s.save()
  assert.deepEqual(dropped.masks[0].items.map((i) => [i.content.kind, i.layer]), [['video', 0], ['image', 0]])
  assert.equal(dropped.photo.name, 'Guitar')
  s.ok('a dropped picture becomes content and leaves the wall photo alone')

  // ---- Coming back ----

  const reference = await s.save()
  // The model cannot be downloaded without a network. That is not what this test is about.
  const real = () => s.problems.filter((e) => !/404/.test(e))
  assert.deepEqual(real(), [])
  await s.app.close()
  page = await s.launch(OFFLINE)
  await page.locator('.projector').waitFor()
  await s.dialogs(red)
  assert.deepEqual(await s.save(), reference)
  await page.waitForTimeout(400)
  const drawn = await colorShare(page, RED, '.projector canvas')
  assert.ok(drawn > 0.01, `the saved image is not shown (${drawn})`)
  s.ok('restart restores the content')

  rmSync(video)
  await page.locator('.mask-list').getByRole('button', { name: 'Mask 1.4' }).click()
  await page.locator('.clip-main').first().click()
  await page.getByText('This video was moved, renamed or deleted.').waitFor()
  assert.deepEqual(real(), [])
  s.ok('a video that has gone missing is pointed out')

  const [whole, ...none] = await mergeBack('Mask 1')
  assert.equal(none.length, 0)
  assert.equal(whole.name, 'Mask 1')
  assert.deepEqual(whole.shapes[0].points.map(({ x, y }) => [Math.round(x / 10), Math.round(y / 10)]), [[20, 15], [140, 15], [140, 90], [20, 90]])
  assert.deepEqual(whole.items.map((i) => i.content.kind), ['video', 'image'])
  s.ok('after a restart the parts still merge back into the whole mask, with the picked part\'s content')
})
