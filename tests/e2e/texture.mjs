// Pictures that repeat and run on without an end.
import assert from 'node:assert/strict'
import { BLUE, RED, Session, YELLOW, contentStage, recordVideo, solidPicture } from './helpers.mjs'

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
  assert.equal(saved.version, 14)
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
})
