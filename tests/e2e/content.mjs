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
