// Games have a place of their own in a mask: moved, resized, stretched and turned by hand, like a picture.
import assert from 'node:assert/strict'
import { Session, contentStage } from './helpers.mjs'

await new Session().run(async (s) => {
  const { page, projector, items } = await contentStage(s)
  await page.locator('.tile', { hasText: 'Maze chase' }).click()
  await page.getByText('with Shift to stretch it').waitFor()

  /** The part of the projector that is lit: left, top, width and height in shares of the mask. */
  let mask = null
  const lit = async () => {
    const [x, y, w, h] = await projector.locator('canvas').evaluate((c) => {
      const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
      ctx.drawImage(c, 0, 0)
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      let [left, top, right, bottom] = [c.width, c.height, 0, 0]
      for (let i = 0; i < d.length / 4; i++) {
        if (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] < 60) continue
        const x = i % c.width
        const y = Math.floor(i / c.width)
        left = Math.min(left, x), right = Math.max(right, x + 1), top = Math.min(top, y), bottom = Math.max(bottom, y + 1)
      }
      return [left, top, right - left, bottom - top]
    })
    mask ??= [x, y, w, h]
    return [(x - mask[0]) / mask[2], (y - mask[1]) / mask[3], w / mask[2], h / mask[3]]
  }
  /** The projector may need a moment when the computer is busy. */
  const is = async (want, what, isRight = (got) => got.every((v, i) => Math.abs(v - want[i]) < 0.02)) => {
    let got = await lit()
    for (const end = Date.now() + 5000; Date.now() < end && !isRight(got); got = await lit()) await projector.waitForTimeout(50)
    assert.ok(isRight(got), `${what}: ${got.map((v) => v.toFixed(3))} instead of ${want}`)
  }
  const at = async (corner) => {
    const b = await page.locator(`.picture-overlay [data-corner="${corner}"]`).boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  await projector.waitForTimeout(800)
  await is([0, 0, 1, 1], 'at first it fills the mask')
  const [left, top] = await at(0)
  const [right, bottom] = await at(2)
  /** A spot of the mask in the window. */
  const spot = (x, y) => [left + (right - left) * x, top + (bottom - top) * y]

  await s.drag(await at(2), spot(0.5, 0.5))
  await is([0, 0, 0.5, 0.5], 'a corner resizes it in proportion')
  await s.drag(spot(0.25, 0.25), spot(0.65, 0.6))
  await is([0.4, 0.35, 0.5, 0.5], 'dragging moves it')
  s.ok('a game is moved and resized by hand, and the wall shows it there')

  await page.keyboard.down('Shift')
  await s.drag(await at(2), spot(0.6, 1))
  await page.keyboard.up('Shift')
  await is([0.4, 0.35, 0.2, 0.65], 'with Shift width and height change apart')
  const [{ content }] = await items()
  assert.ok(Math.abs(content.place.zoom - 0.65) < 0.01 && Math.abs(content.place.zoom * content.place.stretch - 0.2) < 0.01, JSON.stringify(content))
  await page.getByRole('slider', { name: 'Size' }).fill('130')
  await page.waitForTimeout(150)
  assert.ok(Math.abs((await items())[0].content.place.stretch - content.place.stretch) < 1e-6, 'Size changes the proportions')
  await s.menu('Undo')
  await page.waitForTimeout(150)
  await is([0.4, 0.35, 0.2, 0.65], 'undone')
  s.ok('Shift stretches it, and the slider keeps its proportions')

  // Every game shows all of itself in a narrow place: nothing outside, and something at both sides.
  for (const name of ['Snake', 'Brick breaker', 'Maze chase']) {
    await page.locator('.tile', { hasText: name }).click()
    await projector.waitForTimeout(400)
    await is([0.4, 0.35, 0.2, 0.65], name, ([x, y, w, h]) => Math.abs(x - 0.4) < 0.02 && Math.abs(w - 0.2) < 0.025 && y > 0.33 && y + h < 1.02)
  }
  await page.getByRole('slider', { name: 'Turn' }).fill('90')
  await page.waitForTimeout(150)
  const turned = (await items())[0].content
  assert.equal(turned.turn, 90)
  assert.ok(turned.place && turned.place.turn === undefined, 'its angle is kept twice')
  await page.getByRole('button', { name: 'Make it straight' }).click()
  await page.getByRole('button', { name: 'Fill the mask' }).click()
  await is([0, 0, 1, 1], 'it fills the mask again')
  assert.equal((await items())[0].content.place, undefined)
  await page.locator('.tile', { hasText: 'Waves' }).click()
  await page.waitForTimeout(150)
  assert.equal(await page.locator('.picture-overlay [data-corner]').count(), 0, 'other effects have no corners')
  assert.deepEqual(s.problems, [])
  s.ok('another game takes over the place, and one click fills the mask again')
})
