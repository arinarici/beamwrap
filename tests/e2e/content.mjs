// What masks show, one thing after another: effects, text, pictures, videos and the timeline.
import assert from 'node:assert/strict'
import { BLUE, GREEN, RED, Session, YELLOW, colorProportions, colorShare, contentStage, shots, solidPicture } from './helpers.mjs'

await new Session().run(async (s) => {
  const stage = await contentStage(s)
  const { page, projector, clips, items, shows, add, center } = stage

  // ---- One after another ----

  await page.locator('.tile', { hasText: 'Aurora' }).click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${shots}/6-content.png` })
  const frame = () => projector.locator('canvas').evaluate((c) => c.toDataURL())
  const first = await frame()
  await projector.waitForTimeout(150)
  assert.notEqual(first, await frame(), 'the effect stands still on the projector')
  await page.getByRole('slider', { name: 'Speed' }).fill('80')
  assert.deepEqual((await items())[0].content, { kind: 'effect', effect: 'aurora', color: '#2bffa0', speed: 80, intensity: 50, size: 50 })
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
  await page.locator('.tile', { hasText: 'Falling blocks' }).click()
  s.ok('small effects still use the whole mask')

  // The light in the lowest fifth of the mask against the highest one, and in the rightmost against the leftmost.
  const balance = () =>
    projector.locator('canvas').evaluate((c, [left, top, right, bottom]) => {
      const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
      ctx.drawImage(c, 0, 0)
      const light = (x, y, w, h) => ctx.getImageData(x, y, w, h).data.reduce((sum, v, i) => sum + (i % 4 < 3 ? v : 0), 0)
      const width = right - left, height = bottom - top, w = Math.floor(width / 5), h = Math.floor(height / 5)
      const share = (a, b) => a / (a + b)
      return {
        low: share(light(left, bottom - h, width, h), light(left, top, width, h)),
        right: share(light(right - w, top, w, height), light(left, top, w, height))
      }
    }, whole)
  const turnSlider = page.getByRole('slider', { name: 'Turn' })
  const turnedTo = async (value) => {
    await turnSlider.fill(value)
    // The blocks pile up at the bottom while others still fall, so take the middle of a few moments.
    const seen = []
    for (let i = 0; i < 5; i++) {
      await projector.waitForTimeout(150)
      seen.push(await balance())
    }
    const middle = (key) => seen.map((b) => b[key]).sort((a, b) => a - b)[2]
    return { low: middle('low'), right: middle('right') }
  }
  const straight = await turnedTo('0')
  const ways = [straight.low, 1 - (await turnedTo('90')).right, 1 - (await turnedTo('180')).low, (await turnedTo('-90')).right]
  assert.ok(Math.min(...ways) > 0.6, `the blocks do not turn with the slider: ${ways}`)
  assert.equal((await items())[0].content.turn, -90)
  await page.locator('.tile', { hasText: 'Sweep' }).click()
  await page.waitForTimeout(100)
  assert.equal((await items())[0].content.turn, -90, 'another effect lost the angle')
  await page.locator('.tile', { hasText: 'Pulse' }).click()
  await page.waitForTimeout(100)
  assert.equal(await turnSlider.count(), 0, 'an effect that looks the same at any angle can be turned')
  await page.locator('.tile', { hasText: 'Falling blocks' }).click()
  await page.getByRole('button', { name: 'Make it straight' }).click()
  await page.waitForTimeout(100)
  assert.ok(!('turn' in (await items())[0].content))
  s.ok('effects can be turned, and still start at the edge of the mask')

  await add('Next', 'Text')
  await page.getByRole('textbox', { name: 'Text' }).fill('MERHABA ĞÜŞİÖÇ')
  await page.keyboard.press('Space')
  await page.locator('input[type=color]').fill('#00ff00')

  // The size of the text, and how far its middle is from the middle of the mask, as shares of the mask.
  const extent = () =>
    projector.locator('canvas').evaluate((c, [left, top, right, bottom]) => {
      const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
      ctx.drawImage(c, 0, 0)
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      let from = c.width, to = 0, high = c.height, low = 0
      for (let i = 0; i < d.length; i += 4)
        if (d[i + 1] > 128) {
          const x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width)
          ;(from = Math.min(from, x)), (to = Math.max(to, x)), (high = Math.min(high, y)), (low = Math.max(low, y))
        }
      const width = right - left, height = bottom - top
      return {
        width: (to - from) / width, off: ((from + to) / 2 - (left + right) / 2) / width, down: ((high + low) / 2 - (top + bottom) / 2) / height,
        height: (low - high) / height, start: (from - left) / width
      }
    }, whole)
  const measured = async () => {
    await projector.waitForTimeout(250)
    return extent()
  }
  await size.fill('8')
  const before = await measured()
  assert.ok(Math.abs(before.off) < 0.01, `the text is not in the middle: ${before.off}`)
  await page.getByRole('button', { name: 'Font: Helvetica Neue' }).click()
  const fonts = page.getByRole('listbox', { name: 'Font' })
  await fonts.getByRole('option', { name: 'Helvetica Neue', selected: true }).waitFor()
  const count = await fonts.getByRole('option').count()
  assert.ok(count > 100, `only ${count} fonts are listed`)
  await page.getByRole('searchbox', { name: 'Find a font' }).fill('futu')
  assert.equal(await fonts.getByRole('option').count(), 1)
  await fonts.getByRole('option', { name: 'Futura' }).click()
  const futura = await measured()
  assert.ok(Math.abs(futura.width / before.width - 1) > 0.02, 'the projector does not show the new font')
  assert.equal((await items())[1].content.face, 'Futura-Bold')
  await page.getByRole('searchbox', { name: 'Find a font' }).fill('')
  await page.waitForTimeout(100)
  const [chosen, around] = await Promise.all([fonts.getByRole('option', { selected: true }).boundingBox(), fonts.boundingBox()])
  assert.ok(chosen.y >= around.y && chosen.y + chosen.height <= around.y + around.height, 'the font in use is out of sight')
  await page.screenshot({ path: `${shots}/18-fonts.png` })
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(100)
  const next = (await items())[1].content
  assert.ok(next.font.localeCompare('Futura') > 0, `the arrow key went to ${next.font}`)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Escape')
  assert.equal(await fonts.count(), 0)
  await page.getByRole('combobox', { name: 'Style' }).selectOption('Condensed Medium')
  const condensed = await measured()
  assert.ok(condensed.width < futura.width * 0.8, `the condensed style is not narrower: ${condensed.width}, ${futura.width}`)
  await page.getByRole('slider', { name: 'Letter spacing' }).fill('40')
  const spaced = await measured()
  assert.ok(spaced.width > condensed.width * 1.4 && Math.abs(spaced.off) < 0.01, JSON.stringify({ condensed, spaced }))
  await page.getByRole('slider', { name: 'Letter spacing' }).fill('0')
  const side = page.getByRole('group', { name: 'Side' })
  await side.getByRole('button', { name: 'Left' }).click()
  const onLeft = await measured()
  await side.getByRole('button', { name: 'Right' }).click()
  const onRight = await measured()
  assert.ok(onLeft.off < -0.2 && Math.abs(onLeft.off + onRight.off) < 0.01, JSON.stringify({ onLeft, onRight }))
  const { font, face, side: kept, ...rest } = (await items())[1].content
  assert.deepEqual([font, face, kept, 'spacing' in rest], ['Futura', 'Futura-CondensedMedium', 'right', false])
  s.ok(`text can use any of the ${count} fonts on this Mac, in all their styles, with room between the letters and on either side`)

  // Moving it by hand.
  await side.getByRole('button', { name: 'Middle' }).click()
  const still = await measured()
  const outline = page.locator('.picture-outline')
  const [preview, pixels] = [await page.locator('.picture-overlay').boundingBox(), await projector.locator('canvas').evaluate((c) => [c.width, c.height])]
  const mask = { width: ((whole[2] - whole[0]) / pixels[0]) * preview.width, height: ((whole[3] - whole[1]) / pixels[1]) * preview.height }
  const top = preview.y + (whole[1] / pixels[1]) * preview.height
  /** The outline without the width of its line, in pixels of the page. */
  const outlined = () =>
    outline.evaluate((el) => {
      const { left, top } = el.ownerSVGElement.getBoundingClientRect(), b = el.getBBox()
      return { left: left + b.x, top: top + b.y, width: b.width, height: b.height }
    })
  const hugs = (await outlined()).width / mask.width
  assert.ok(Math.abs(hugs - still.width) < 0.03, `the outline is ${hugs} wide, the text ${still.width}`)
  const dragText = async (x, y) => {
    const from = await center(outline)
    await s.drag(from, [from[0] + x, from[1] + y])
    return measured()
  }
  const moved = await dragText(mask.width * 0.2, mask.height * 0.25)
  assert.ok(Math.abs(moved.off - still.off - 0.2) < 0.01 && Math.abs(moved.down - still.down - 0.25) < 0.01, JSON.stringify({ still, moved }))
  await page.keyboard.press('Shift+ArrowLeft')
  await page.waitForTimeout(100)
  const nudged = (await items())[1].content
  assert.ok(Math.abs(nudged.x - 0.19) < 0.005 && Math.abs(nudged.y - 0.25) < 0.005, JSON.stringify(nudged))
  await s.menu('Undo')
  await s.menu('Undo')
  await page.waitForTimeout(100)
  assert.ok(!('x' in (await items())[1].content), 'a drag is one undo step')
  await dragText(mask.width * 0.2, -mask.height / 2 + (await outlined()).height / 2 + 3)
  const atTop = await outlined()
  assert.ok(Math.abs(atTop.top - top) < 1, `the text is ${atTop.top - top} px from the edge of the mask instead of on it`)
  // The rows of pixels with text in them, all there, with the accents on the letters.
  assert.ok(Math.abs((await measured()).height - still.height) < 0.005, 'the edge of the mask cuts into the letters')
  await page.screenshot({ path: `${shots}/19-text.png` })
  await side.getByRole('button', { name: 'Left' }).click()
  const corner = await measured()
  assert.ok(Math.abs(corner.off - onLeft.off) < 0.01 && corner.down < -0.35, JSON.stringify({ corner, onLeft }))
  await page.getByRole('button', { name: 'Put it back in the middle' }).click()
  const back = await measured()
  assert.ok(Math.abs(back.off - still.off) < 0.005 && Math.abs(back.down - still.down) < 0.005, JSON.stringify({ still, back }))
  // The same by numbers.
  await page.getByRole('slider', { name: 'Horizontal' }).fill('-20')
  await page.getByRole('slider', { name: 'Vertical' }).fill('30')
  const set = await measured()
  assert.ok(Math.abs(set.off - still.off + 0.2) < 0.005 && Math.abs(set.down - still.down + 0.3) < 0.005, JSON.stringify({ still, set }))
  await page.getByRole('slider', { name: 'Horizontal' }).fill('0')
  await page.getByRole('slider', { name: 'Vertical' }).fill('0')
  await page.waitForTimeout(100)
  assert.ok(!('x' in (await items())[1].content || 'y' in (await items())[1].content))
  // What does not fit the mask comes into view when it is moved.
  await page.getByRole('textbox', { name: 'Text' }).fill('WWWWWWWWWWWWWWWWWWWW')
  await size.fill('90')
  const wide = await dragText(mask.width * 0.3, 0)
  assert.ok(wide.start < 0.05, `letters are missing from ${wide.start} of the mask`)
  // All of it is there, up to the last letter.
  await side.getByRole('button', { name: 'Right' }).click()
  const end = await measured()
  assert.ok(Math.abs(end.off + end.width / 2 - 0.47) < 0.02 && end.start < 0.02, `the end of the text is missing: ${JSON.stringify(end)}`)
  await page.getByRole('textbox', { name: 'Text' }).fill('MERHABA ĞÜŞİÖÇ ')
  await size.fill('8')
  // Turned by hand it stays where it is, on a side of the mask too.
  const middle = await center(outline)
  const turnHandle = page.locator('[data-turn]')
  const [hx, hy] = await center(turnHandle)
  await s.drag([hx, hy], [middle[0] - (hy - middle[1]), middle[1]])
  const now = await center(outline)
  assert.ok(Math.hypot(now[0] - middle[0], now[1] - middle[1]) < 1.5, `turning moved the text from ${middle} to ${now}`)
  assert.equal((await items())[1].content.turn, 90)
  await page.getByRole('button', { name: 'Put it back in the middle' }).click()
  await page.getByRole('button', { name: 'Make it straight' }).click()
  s.ok('text can be moved by hand, with the arrow keys and by numbers, and snaps to the mask')

  // The mask's edge is in the preview, never on the projector.
  const color = (await s.save()).masks[0].color
  const edgeColor = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const lit = async () => {
    await page.waitForTimeout(150)
    return [await colorShare(page, edgeColor, '.projector canvas'), await colorShare(projector, edgeColor)]
  }
  const outlines = page.getByRole('button', { name: 'Outlines' })
  assert.equal(await outlines.getAttribute('aria-pressed'), 'true')
  const [seen, onWall] = await lit()
  assert.ok(seen > 0.001 && onWall === 0, `outlines: ${seen} in the preview, ${onWall} on the projector`)
  await outlines.click()
  assert.deepEqual(await lit(), [0, 0], 'the outlines do not go away')
  await outlines.click()
  s.ok('the preview shows where the masks are, if wanted')

  await size.fill('35')
  await page.getByRole('group', { name: 'Scroll' }).getByRole('button', { name: 'Left' }).click()
  await shows(GREEN, 'text', 0.01)
  assert.match((await items())[1].content.text, /ĞÜŞİÖÇ $/)
  // Now and then only the end of the text is in sight.
  const shaped = async (fits) => {
    let shape
    for (const end = Date.now() + 5000; Date.now() < end && !fits(shape); await projector.waitForTimeout(50)) shape = await colorProportions(projector, GREEN)
    return shape
  }
  const flat = await shaped((v) => v > 2)
  const lifted = await dragText(60, -mask.height * 0.2)
  assert.ok(Math.abs(lifted.down + 0.2) < 0.05, JSON.stringify(lifted))
  assert.ok(!('x' in (await items())[1].content), 'scrolling text moved along its own line')
  assert.deepEqual([await page.getByRole('slider', { name: 'Horizontal' }).count(), await page.getByRole('slider', { name: 'Vertical' }).count()], [0, 1])
  await page.getByRole('button', { name: 'Put it back in the middle' }).click()
  // Up and down: it goes through the mask, and comes back.
  const scroll = page.getByRole('group', { name: 'Scroll' })
  await page.getByRole('slider', { name: 'Speed' }).fill('100')
  await size.fill('8')
  for (const [way, sign] of [['Up', -1], ['Down', 1]]) {
    await scroll.getByRole('button', { name: way }).click()
    const steps = []
    let last = (await measured()).down
    let from = 1, to = -1
    for (let i = 0; i < 14; i++) {
      await projector.waitForTimeout(100)
      const { down, off } = await extent()
      assert.ok(Math.abs(off) < 0.02, `it left the middle: ${off}`)
      if (Number.isFinite(down) && Math.abs(down - last) < 0.3) steps.push(Math.sign(down - last))
      ;(last = down), (from = Math.min(from, down)), (to = Math.max(to, down))
    }
    assert.ok(steps.filter((d) => d === sign).length > steps.length * 0.7, `${way}: ${steps}`)
    assert.ok(to - from > 0.5, `${way}: it only went from ${from} to ${to}`)
  }
  assert.deepEqual([await page.getByRole('slider', { name: 'Horizontal' }).count(), await page.getByRole('slider', { name: 'Vertical' }).count()], [1, 0])
  await scroll.getByRole('button', { name: 'Left' }).click()
  await page.getByRole('slider', { name: 'Speed' }).fill('50')
  await size.fill('35')
  await page.getByRole('slider', { name: 'Turn' }).fill('90')
  await page.waitForTimeout(300)
  const upright = await shaped((v) => v < 0.7)
  assert.ok(flat > 2 && upright < 0.7, `turned text went from ${flat} to ${upright} times as wide as high`)
  assert.equal((await items())[1].content.turn, 90)
  await page.getByRole('button', { name: 'Make it straight' }).click()
  await page.waitForTimeout(100)
  assert.ok(!('turn' in (await items())[1].content))
  s.ok('text can be typed, colored, scrolled in four directions and turned')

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
