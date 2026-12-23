// What masks show, one thing after another: effects, text, pictures, videos and the timeline.
import assert from 'node:assert/strict'
import { BLUE, GREEN, RED, Session, YELLOW, colorProportions, contentStage, shots, solidPicture } from './helpers.mjs'

await new Session().run(async (s) => {
  const stage = await contentStage(s)
  const { page, projector, clips, items, shows, add, center } = stage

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

  // Where the light is, as shares of the lit area at medium size: how bright each tenth of the height
  // gets, and how far the brightest spot is from the middle.
  let whole = null
  const light = () =>
    projector.locator('canvas').evaluate((c, whole) => {
      const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
      ctx.drawImage(c, 0, 0)
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      const at = (i) => d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]
      const lit = [c.width, c.height, 0, 0]
      for (let i = 0; i < d.length / 4; i++) {
        const x = i % c.width, y = Math.floor(i / c.width)
        if (at(i) > 6) lit.splice(0, 4, Math.min(lit[0], x), Math.min(lit[1], y), Math.max(lit[2], x), Math.max(lit[3], y))
      }
      const [left, top, right, bottom] = whole ?? lit
      const tenths = Array(10).fill(0)
      let best = 0, away = 0
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++) {
          const v = at(y * c.width + x), tenth = Math.floor((10 * (y - top)) / (bottom - top))
          tenths[tenth] = Math.max(tenths[tenth], v)
          if (v > best) (best = v), (away = Math.abs((x - left) / (right - left) - 0.5))
        }
      return { lit, tenths, away }
    }, whole)
  const size = page.getByRole('slider', { name: 'Size' })
  await page.locator('.tile', { hasText: 'Waves' }).click()
  await projector.waitForTimeout(300)
  whole = (await light()).lit
  for (const value of ['0', '22']) {
    await size.fill(value)
    await projector.waitForTimeout(150)
    const { tenths } = await light()
    assert.ok(Math.min(...tenths) > 250, `at size ${value} Waves leaves part of the mask dark: ${tenths}`)
  }
  await page.locator('.tile', { hasText: 'Moving light' }).click()
  await size.fill('0')
  let away = 0
  for (const end = Date.now() + 4000; Date.now() < end && away < 0.25; ) {
    await projector.waitForTimeout(50)
    away = Math.max(away, (await light()).away)
  }
  assert.ok(away > 0.25, `a small moving light stays in the middle (${away})`)
  await size.fill('50')
  await page.locator('.tile', { hasText: 'Fire' }).click()
  s.ok('small effects still use the whole mask')

  await add('Next', 'Text')
  await page.getByRole('textbox', { name: 'Text' }).fill('MERHABA ĞÜŞİÖÇ')
  await page.keyboard.press('Space')
  await page.locator('input[type=color]').fill('#00ff00')
  await page.getByRole('button', { name: 'Left', exact: true }).click()
  await shows(GREEN, 'text', 0.01)
  assert.match((await items())[1].content.text, /ĞÜŞİÖÇ $/)
  const flat = await colorProportions(projector, GREEN)
  await page.getByRole('slider', { name: 'Turn' }).fill('90')
  await page.waitForTimeout(300)
  const upright = await colorProportions(projector, GREEN)
  assert.ok(flat > 2 && upright < 0.7, `turned text went from ${flat} to ${upright} times as wide as high`)
  assert.equal((await items())[1].content.turn, 90)
  await page.getByRole('button', { name: 'Make it straight' }).click()
  await page.waitForTimeout(100)
  assert.ok(!('turn' in (await items())[1].content))
  s.ok('text can be typed, colored, scrolled and turned')

  const red = s.write('Red.png', await solidPicture(page, '#ff0000'))
  await s.dialogs(red)
  await add('Next', 'Image')
  await shows(RED, 'image')

  const video = await stage.video()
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

  // The model cannot be downloaded without a network. That is not what this test is about.
  assert.deepEqual(s.problems.filter((e) => !/404/.test(e)), [])
})
