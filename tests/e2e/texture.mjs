// Pictures that repeat and run on without an end.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { BLUE, GREEN, RED, Session, YELLOW, contentStage, recordVideo, solidPicture } from './helpers.mjs'

const WHITE = [255, 255, 255]

/** A white square in the middle of a black tile. */
const dot = (page) =>
  page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 300 })
    const x = c.getContext('2d')
    x.fillRect(0, 0, 300, 300)
    x.fillStyle = '#ffffff'
    x.fillRect(120, 120, 60, 60)
    return c.toDataURL('image/png').split(',')[1]
  })

/** Where the lit pixels are on average, as shares of the canvas, their share of it, and how many lit runs the busiest row has. */
const lit = (page) =>
  page.locator('canvas').evaluate((c) => {
    const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
    ctx.drawImage(c, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let [n, sumX, sumY, runs] = [0, 0, 0, 0]
    for (let y = 0; y < c.height; y++) {
      let [inRow, was] = [0, false]
      for (let x = 0; x < c.width; x++) {
        const is = d[(y * c.width + x) * 4] > 128
        if (is) n++, (sumX += x), (sumY += y)
        if (is && !was) inRow++
        was = is
      }
      runs = Math.max(runs, inRow)
    }
    return { x: sumX / n / c.width, y: sumY / n / c.height, share: n / (c.width * c.height), runs }
  })

await new Session().run(async (s) => {
  const { page, projector, share, items } = await contentStage(s)
  const set = async (name, value) => {
    await page.getByRole('slider', { name, exact: true }).fill(String(value))
    await projector.waitForTimeout(150)
  }
  const choose = async (name, base64) => {
    await s.dialogs(s.write(`${name}.png`, base64))
    await page.getByRole('button', { name: 'Choose another image…' }).click()
    await page.locator('.file-name', { hasText: name }).waitFor()
    await projector.waitForTimeout(300)
  }
  const shown = async () => (await items()).at(-1).content
  /** How far the square goes in a moment. Right and down are more. */
  const travel = async () => {
    const from = await lit(projector)
    await projector.waitForTimeout(400)
    const to = await lit(projector)
    return [to.x - from.x, to.y - from.y]
  }
  const rest = async () => {
    await page.getByRole('button', { name: 'Make it stand still' }).click()
    await projector.waitForTimeout(150)
  }

  await s.dialogs(s.write('Dot.png', await dot(page)))
  await page.locator('.kinds').getByRole('button', { name: 'Image' }).click()
  await page.locator('.file-name', { hasText: 'Dot' }).waitFor()
  await projector.waitForTimeout(300)
  const still = await lit(projector)
  assert.equal(still.runs, 1)
  assert.deepEqual(await travel(), [0, 0])
  for (const [name, speed, axis, way] of [
    ['Horizontal speed', 15, 0, 1], ['Horizontal speed', -15, 0, -1], ['Vertical speed', 15, 1, -1], ['Vertical speed', -15, 1, 1]
  ]) {
    await set(name, speed)
    const moved = await travel()
    assert.ok(moved[axis] * way > 0.005, `${name} ${speed} went ${moved}`)
    assert.ok(Math.abs(moved[1 - axis]) < 0.002, `${name} ${speed} drifted aside: ${moved}`)
    await rest()
    assert.deepEqual(await lit(projector), still, 'it does not go back to its place')
  }
  s.ok('an image runs to the right, left, up and down, and stands still again')

  // Turned a quarter, it still runs the way the sliders say.
  await set('Turn', 90)
  await set('Horizontal speed', 15)
  const turned = await travel()
  assert.ok(turned[0] > 0.005 && Math.abs(turned[1]) < 0.002, `turned, it went ${turned}`)
  await rest()
  await set('Turn', 0)
  s.ok('turning the image does not turn the way it runs')

  await set('Tile', 4)
  const tiled = await lit(projector)
  assert.equal(tiled.runs, 4)
  await choose('White', await solidPicture(page, '#ffffff'))
  const full = await lit(projector)
  await set('Horizontal speed', 60)
  await set('Vertical speed', -35)
  for (let i = 0; i < 6; i++) {
    await projector.waitForTimeout(120)
    assert.ok(Math.abs((await lit(projector)).share - full.share) < 1e-4, 'a gap opens while it runs')
  }
  s.ok('it repeats across the mask, and runs without gaps')

  await page.getByRole('button', { name: 'One I pick' }).click()
  await page.locator('.color-field input').fill('#ff0000')
  await projector.waitForTimeout(200)
  assert.ok(Math.abs((await share(RED)) - full.share) < 0.01, 'white did not take the color')
  await choose('Dot', await dot(page))
  const { tiles, runX, runY, color } = await shown()
  assert.deepEqual([tiles, runX, runY, color], [4, 60, -35, '#ff0000'])
  const red = await share(RED)
  assert.ok(red > 0.005 && red < full.share / 5, `black took the color as well: ${red}`)
  s.ok('white parts take a color, black stays black, and another image keeps the settings')

  const saved = await s.save()
  assert.equal(saved.version, 16)
  await s.dialogs(s.project)
  await s.menu('Open…')
  await projector.waitForTimeout(800)
  assert.deepEqual((await s.save()).masks[0].items, saved.masks[0].items)
  await page.locator('.clip-main').first().click()
  assert.equal(await page.getByRole('slider', { name: 'Tile', exact: true }).inputValue(), '4')
  s.ok('a saved project keeps all of it')

  await s.dropFiles([s.write('Clip.mp4', await recordVideo(page))])
  await page.locator('.file-name', { hasText: 'Clip' }).waitFor()
  await page.getByRole('button', { name: 'Fill the mask' }).click()
  const seen = async (what) => {
    await projector.waitForTimeout(500)
    const now = (await share(BLUE)) + (await share(YELLOW))
    assert.ok(now > 0.2, `${what}, the video is gone: ${now}`)
  }
  await seen('at first')
  await set('Tile', 5)
  await set('Horizontal speed', 40)
  await seen('repeated')
  await set('Tile', 1)
  await rest()
  await seen('once again')
  assert.deepEqual(s.problems, [])
  s.ok('a video repeats and runs as well')

  // ---- Over another mask ----

  const step = (name) => page.getByRole('navigation').getByRole('button', { name }).click()
  const pick = (name) => page.locator('.mask-list .mask-name', { hasText: new RegExp(`^${name}$`) }).click()
  const dark = (name) => page.getByRole('group', { name: 'Dark parts' }).getByRole('button', { name })
  await step(/Mask/)
  await page.getByRole('button', { name: 'Duplicate mask' }).click()
  await step(/Content/)
  await pick('Mask 1')
  assert.equal(await page.getByRole('group', { name: 'Dark parts' }).count(), 0, 'the mask at the back has a setting that does nothing')
  while (await page.locator('.clip-remove').count()) await page.locator('.clip-remove').first().click()
  await page.locator('.kinds').getByRole('button', { name: 'Color' }).click()
  await page.locator('.panel input[type=color]').fill('#00ff00')
  await pick('Mask 1 copy')
  while (await page.locator('.clip-remove').count()) await page.locator('.clip-remove').first().click()
  await s.dialogs(join(s.work, 'Dot.png'))
  await page.locator('.kinds').getByRole('button', { name: 'Image' }).click()
  await page.locator('.file-name', { hasText: 'Dot' }).waitFor()
  await projector.waitForTimeout(400)
  assert.ok((await share(GREEN)) < 0.002, 'the mask behind shows without being asked to')
  const square = await share(WHITE)
  await dark('See-through').click()
  await projector.waitForTimeout(300)
  const around = await share(GREEN)
  assert.ok(Math.abs(around + square - full.share) < 0.01, `green ${around} and white ${square} do not fill ${full.share}`)
  assert.ok(Math.abs((await share(WHITE)) - square) < 0.001, 'the light parts are see-through as well')
  await set('Horizontal speed', 40)
  await set('Tile', 3)
  for (let i = 0; i < 4; i++) {
    await projector.waitForTimeout(100)
    const sum = (await share(GREEN)) + (await share(WHITE))
    assert.ok(Math.abs(sum - full.share) < 0.02, `running, green and white cover ${sum} instead of ${full.share}`)
  }
  assert.equal((await s.save()).masks[1].through, true)
  s.ok('the mask behind shows through the dark parts of a running texture, once that is asked for')

  // Fading from one item to the next must not let black in.
  await page.locator('.add-clip').getByRole('button', { name: 'Next' }).click()
  await page.locator('.kinds').getByRole('button', { name: 'Image' }).click()
  await page.locator('.clip').nth(1).waitFor()
  for (const i of [0, 1]) {
    const edge = page.locator('.clip-edge').nth(i)
    await edge.focus()
    while (Number(await edge.getAttribute('aria-valuenow')) > 2) await page.keyboard.press('ArrowLeft')
  }
  await page.getByRole('button', { name: 'Play all' }).click()
  let least = 1
  for (let i = 0; i < 40; i++) {
    least = Math.min(least, await share(GREEN))
    await projector.waitForTimeout(60)
  }
  assert.ok(least > full.share * 0.7, `green drops to ${least} of ${full.share}`)
  await page.locator('.clip-main').nth(1).click()
  await page.locator('.clip-remove').nth(1).click()
  s.ok('it goes on showing through while one item fades into the next')

  await page.locator('.clip-main').first().click()
  await choose('White', await solidPicture(page, '#ffffff'))
  await set('Follow the surface', 100)
  await page.locator('.relief-view canvas').first().waitFor({ timeout: 60000 })
  await projector.waitForTimeout(500)
  for (let i = 0; i < 4; i++) {
    await projector.waitForTimeout(100)
    assert.ok(Math.abs((await share(WHITE)) - full.share) < 0.002, 'bending opens gaps between the tiles')
  }
  await choose('Dot', await dot(page))
  await set('Follow the surface', 100)
  const bent = (await share(GREEN)) + (await share(WHITE))
  assert.ok(Math.abs(bent - full.share) < 0.03, `bent, green and white cover ${bent} instead of ${full.share}`)
  s.ok('it bends to the surface while it runs, without gaps')

  await page.locator('.clip-remove').first().click()
  await page.locator('.tile', { hasText: 'Lightning' }).click()
  await projector.waitForTimeout(500)
  // Its glow reaches far, so this looks for what is still more green than anything else.
  const greenish = await projector.locator('canvas').evaluate((c) => {
    const x = new OffscreenCanvas(c.width, c.height).getContext('2d')
    x.drawImage(c, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i + 1] > d[i] + 80 && d[i + 1] > d[i + 2] + 80) n++
    return n / (d.length / 4)
  })
  assert.ok(greenish > full.share * 0.6 && greenish < full.share * 0.999, `behind lightning, green covers ${greenish} of ${full.share}`)
  await dark('Stay black').click()
  await projector.waitForTimeout(300)
  assert.ok((await share(GREEN)) < 0.002)
  await s.menu('Undo')
  assert.equal((await s.save()).masks[1].through, true)
  assert.deepEqual(s.problems, [])
  s.ok('effects can be see-through too, and undo takes it back')
})
