// Resizing a whole shape by a corner of its frame: in proportion, or with Shift width and height apart.
import assert from 'node:assert/strict'
import { OFFLINE, Session, drawPhoto } from './helpers.mjs'

await new Session().run(async (s) => {
  const page = await s.launch(OFFLINE)
  await s.dialogs(s.write('Shelf.png', await drawPhoto(page)))
  await page.getByRole('button', { name: 'Choose photo…' }).click()
  await page.locator('.mask-surface').waitFor()
  await page.getByRole('button', { name: 'Shape' }).click()
  await page.getByRole('button', { name: 'Rectangle' }).click()
  await s.dragPhoto([400, 300], [700, 900])

  const seen = () => page.locator('.shape-line').first().evaluate((el) => {
    const { x, y, width, height } = el.getBBox()
    return [x, y, width, height]
  })
  const is = async (want, what) => {
    const got = await seen()
    assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 5), `${what}: ${got.map(Math.round)} instead of ${want}`)
  }
  /** Takes hold of a corner of the frame and moves it, in pixels of the photo. */
  const pull = async (corner, [x, y]) => {
    const b = await page.locator(`.shape-editor [data-corner="${corner}"]`).boundingBox()
    const [from, to] = [await s.onPhoto(0, 0), await s.onPhoto(x, y)]
    const [atX, atY] = [b.x + b.width / 2, b.y + b.height / 2]
    await page.mouse.move(atX, atY)
    await page.mouse.down()
    await page.mouse.move(atX + to[0] - from[0], atY + to[1] - from[1], { steps: 6 })
    await page.waitForTimeout(80)
  }
  const letGo = async () => {
    await page.mouse.up()
    await page.waitForTimeout(200)
  }
  await page.getByText('with Shift to stretch it').waitFor()
  await is([400, 300, 300, 600], 'as drawn')

  await page.keyboard.down('Shift')
  await pull(2, [200, 0])
  await letGo()
  await is([400, 300, 500, 600], 'only wider')
  await pull(0, [0, -100])
  await letGo()
  await is([400, 200, 500, 700], 'only taller')
  const [{ shapes }] = (await s.save()).masks
  assert.ok(Math.abs(shapes[0].points[0].y - 200) < 5 && Math.abs(shapes[0].points[2].x - 900) < 5, 'the mask did not follow')
  s.ok('with Shift a corner changes width and height apart')

  // Shift counts from the moment it is pressed, and Option keeps the middle.
  await page.keyboard.up('Shift')
  await pull(2, [100, 140])
  await is([400, 200, 600, 840], 'in proportion')
  await page.keyboard.down('Shift')
  await page.waitForTimeout(80)
  await is([400, 200, 600, 840], 'the same corner')
  await page.keyboard.up('Shift')
  await letGo()
  await pull(2, [-100, 0])
  const even = await seen()
  assert.ok(Math.abs(even[3] / even[2] - 1.4) < 0.02, `without Shift the proportions change: ${even}`)
  await page.keyboard.down('Shift')
  await page.waitForTimeout(80)
  await is([400, 200, 500, 840], 'Shift, pressed after the pointer has stopped')
  await page.keyboard.down('Alt')
  await page.waitForTimeout(80)
  await is([500, 200, 400, 840], 'Shift and Option')
  await page.keyboard.up('Alt')
  await page.keyboard.up('Shift')
  await letGo()
  assert.ok(Math.abs((await seen())[3] / (await seen())[2] - 1.4) < 0.02, 'what counts is what is held at the end')
  await s.menu('Undo')
  await page.waitForTimeout(100)
  await is([400, 200, 600, 840], 'undone')
  assert.deepEqual(s.problems, [])
  s.ok('without Shift it keeps its proportions, and the keys count while dragging')
})
