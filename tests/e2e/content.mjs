// What masks show: effects, text, pictures, videos, layers, layout and the timeline.
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { OFFLINE, Session, colorShare, drawPhoto, recordVideo, shots, solidPicture } from './helpers.mjs'

const RED = [255, 0, 0]
const GREEN = [0, 255, 0]
const BLUE = [0, 0, 255]
const YELLOW = [255, 255, 0]

await new Session().run(async (s) => {
  let page = await s.launch(OFFLINE)
  await s.dialogs(s.write('Guitar.png', await drawPhoto(page)))
  await page.getByRole('button', { name: 'Choose photo…' }).click()
  await page.locator('.mask-surface').waitFor()
  await page.getByRole('button', { name: 'Shape' }).click()
  for (const [x, y] of [[200, 150], [1400, 150], [1400, 900], [200, 900], [200, 150]]) await s.clickPhoto(x, y)
  await page.getByRole('button', { name: 'Next: align it' }).click()
  await page.getByRole('button', { name: 'Next: add content' }).click()
  const projector = await s.openPreview()
  await projector.locator('canvas').waitFor()

  const clips = page.locator('.clip')
  const items = async (mask = 0) => (await s.save()).masks[mask].items
  const share = (color, on = projector) => colorShare(on, color)
  const shows = async (color, what, enough = 0.02) => {
    let now = 0
    for (const end = Date.now() + 8000; Date.now() < end && now < enough; ) {
      now = await share(color)
      if (now < enough) await projector.waitForTimeout(50)
    }
    assert.ok(now >= enough, `${what} is not on the projector (${now})`)
  }
  const add = async (where, kind) => {
    await page.locator('.add-clip').getByRole('button', { name: where }).click()
    await page.locator('.kinds').getByRole('button', { name: kind }).click()
  }

  // ---- One after another ----

  await page.locator('.tile', { hasText: 'Fire' }).click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${shots}/6-content.png` })
  const frame = () => projector.locator('canvas').evaluate((c) => c.toDataURL())
  const first = await frame()
  await projector.waitForTimeout(150)
  assert.notEqual(first, await frame(), 'the effect stands still on the projector')
  await page.getByRole('slider', { name: 'Speed' }).fill('80')
  assert.deepEqual((await items())[0].content, { kind: 'effect', effect: 'fire', color: '#ff5a14', speed: 80, intensity: 50, size: 50 })
  s.ok('an effect runs on the projector and its sliders are saved')

  await add('Next', 'Text')
  await page.getByRole('textbox', { name: 'Text' }).fill('MERHABA ĞÜŞİÖÇ')
  await page.keyboard.press('Space')
  await page.locator('input[type=color]').fill('#00ff00')
  await page.getByRole('button', { name: 'Left', exact: true }).click()
  await shows(GREEN, 'text', 0.01)
  assert.match((await items())[1].content.text, /ĞÜŞİÖÇ $/)
  s.ok('text can be typed, colored and scrolled')

  const red = s.write('Red.png', await solidPicture(page, '#ff0000'))
  const green = s.write('Green.png', await solidPicture(page, '#00ff00'))
  const blue = s.write('Blue.png', await solidPicture(page, '#0000ff'))
  await s.dialogs(red)
  await add('Next', 'Image')
  await shows(RED, 'image')

  const recorded = s.write('recorded.mp4', await recordVideo(page))
  const video = join(s.work, 'Clip 1.mov')
  execFileSync('/usr/bin/avconvert', ['--preset', 'PresetHighestQuality', '--source', recorded, '--output', video], { stdio: 'ignore' })
  await s.dialogs(video)
  await add('Next', 'Video')
  await clips.nth(3).waitFor()
  await shows(BLUE, 'the first half of the video')
  await shows(YELLOW, 'the second half of the video')
  const clip = (await items())[3]
  assert.equal(clip.content.path, video)
  assert.ok(clip.duration >= 1 && clip.duration <= 3, `video length ${clip.duration}`)
  s.ok('images and MOV videos play on the projector')

  // ---- Timeline ----

  await page.keyboard.press('Delete')
  await page.waitForTimeout(100)
  assert.equal(await clips.count(), 3)
  await s.menu('Undo')
  await page.waitForTimeout(100)
  assert.equal(await clips.count(), 4)
  await clips.nth(3).getByRole('button', { name: 'Remove Clip 1.mov' }).click()
  await page.waitForTimeout(100)
  assert.equal(await clips.count(), 3)
  await s.menu('Undo')
  await page.waitForTimeout(100)
  s.ok('Delete and the button on a clip remove it, undo brings it back')

  const center = async (locator) => {
    const b = await locator.boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const third = await clips.nth(1).boundingBox()
  await s.drag(await center(clips.nth(2)), [third.x + 5, third.y + 20])
  assert.deepEqual((await items()).map((i) => i.content.kind), ['effect', 'image', 'text', 'video'])
  await s.menu('Undo')
  await page.waitForTimeout(100)
  assert.deepEqual((await items()).map((i) => i.content.kind), ['effect', 'text', 'image', 'video'], 'a drag is one undo step')
  await s.menu('Redo')
  await page.waitForTimeout(150)

  const edge = clips.nth(0).locator('.clip-edge')
  const from = await center(edge)
  await s.drag(from, [from[0] - 60, from[1]])
  const shorter = (await items())[0].duration
  assert.ok(shorter < 10 && shorter >= 1, `dragging the edge gave ${shorter} s`)
  for (const [i, seconds] of [[0, 1], [1, 2], [2, 1]]) {
    const slider = clips.nth(i).locator('.clip-edge')
    await slider.focus()
    const now = Number(await slider.getAttribute('aria-valuenow'))
    for (let k = now; k > seconds; k--) await page.keyboard.press('ArrowLeft')
  }
  await page.locator('.joint').nth(1).click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  const timed = await items()
  assert.deepEqual(timed.slice(0, 3).map((i) => i.duration), [1, 2, 1])
  assert.equal(timed[1].transition, 'wipe')
  s.ok('clips can be dragged into order, stretched, and given a transition')

  await page.getByRole('button', { name: 'Play all' }).click()
  await shows(RED, 'the image in the sequence')
  await page.screenshot({ path: `${shots}/7-timeline.png` })
  await shows(GREEN, 'the text in the sequence', 0.005)
  await shows(RED, 'the image, second time around')
  s.ok('items play in turn, over and over')

  // ---- Layers and layout ----

  for (let i = 0; i < 3; i++) {
    await clips.nth(1).locator('.clip-main').click()
    await page.keyboard.press('Delete')
    await page.waitForTimeout(60)
  }
  await clips.nth(0).locator('.clip-main').click()
  await page.keyboard.press('Backspace')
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
  await page.screenshot({ path: `${shots}/8-layers.png` })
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
  const parts = (await s.save()).masks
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
    return (await s.save()).masks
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
  assert.deepEqual(dropped.masks[3].items.map((i) => [i.content.kind, i.layer]), [['video', 0], ['image', 0]])
  assert.equal(dropped.photo.name, 'Guitar')
  s.ok('a dropped picture becomes content and leaves the wall photo alone')

  // ---- Coming back ----

  const reference = await s.save()
  await page.waitForTimeout(1500)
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
