// Masks that follow the music. The projector is told how loud each band is, instead of waiting for real sound.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Session, contentStage, shots, solidPicture } from './helpers.mjs'

const BANDS = 32
const all = (level) => Array(BANDS).fill(level)
/** Only the lowest or highest share of the bands. */
const low = (share, level = 1) => all(0).map((_, i) => (i < share * BANDS ? level : 0))
const high = (share, level = 1) => low(share, level).reverse()

// Three rows of four bricks. The middle row is half a brick to the right.
const brick = (row, column) => [220 + 260 * column + (row % 2) * 130, 180 + 230 * row]
const BRICKS = [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => [r, c]))
const wall = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1200">${BRICKS.map(([r, c]) => {
  const [x, y] = brick(r, c)
  return `<rect id="Brick ${r}${c}" x="${x}" y="${y}" width="240" height="210"/>`
}).join('')}</svg>`

await new Session().run(async (s) => {
  const { page, projector, add } = await contentStage(s)
  page.setDefaultTimeout(6000)
  // Without permission nothing listens, so nothing gets in the way of the made-up levels.
  await page.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new DOMException('made up', 'NotAllowedError'))
  })
  await s.app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('sound:canHearMac')
    ipcMain.handle('sound:canHearMac', () => true)
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const reaction = page.getByRole('group', { name: 'React to music' })
  const direction = page.getByRole('group', { name: 'Direction' })
  const picked = (group) => group.locator('[aria-pressed="true"]').innerText()
  const slider = async (name, value) => page.getByRole('slider', { name, exact: true }).fill(String(value))
  const row = (name) => page.locator('.mask-name', { hasText: name })
  const step = (name) => page.locator('nav').getByRole('button', { name }).click()
  const undo = () => page.getByRole('button', { name: 'Undo' }).click()

  /** Tells the projector how loud the music is, and gives it time to draw. */
  const play = async (levels) => {
    await page.waitForTimeout(80)
    await s.app.evaluate(({ BrowserWindow }, levels) => {
      for (const w of BrowserWindow.getAllWindows()) if (w.getContentSize()[0] === 960) w.webContents.send('to-output', { type: 'sound', levels })
    }, levels)
    await projector.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))))
  }
  const picture = () => projector.locator('canvas').evaluate((c) => c.toDataURL())
  /** How bright spots of the photo are on the projector, 0..1. */
  const light = (spots) =>
    projector.locator('canvas').evaluate((c, spots) => {
      const pen = new OffscreenCanvas(c.width, c.height).getContext('2d')
      pen.drawImage(c, 0, 0)
      const k = Math.min(c.width / 1600, c.height / 1200)
      return spots.map(([x, y]) => {
        const d = pen.getImageData(Math.round((x - 800) * k + c.width / 2) - 4, Math.round((y - 600) * k + c.height / 2) - 4, 8, 8).data
        let top = 0
        for (let i = 0; i < d.length; i += 4) top += Math.max(d[i], d[i + 1], d[i + 2])
        return top / (d.length / 4) / 255
      })
    }, spots)
  const middles = BRICKS.map(([r, c]) => [brick(r, c)[0] + 120, brick(r, c)[1] + 105])
  let full
  /** Which bricks are lit, row by row from the top: 1 for fully, 0 for dark, and - for in between. */
  const bricks = async () => {
    const now = await light(middles)
    const shares = now.map((v, i) => v / full[i])
    return [0, 4, 8].map((i) => shares.slice(i, i + 4).map((v) => (v > 0.97 ? '1' : v < 0.03 ? '0' : '-')).join('')).join(' ')
  }

  const isOff = async () => assert.equal(await picked(reaction), 'Off')
  await isOff()
  assert.ok(await reaction.getByRole('button', { name: 'Equalizer' }).isDisabled(), 'one mask has an equalizer')
  await s.dropFiles([s.write('Wall.svg', Buffer.from(wall).toString('base64'))])
  await page.locator('.mask-list').waitFor()
  await step('Content')
  await isOff()
  await play(null)
  full = await light(middles)
  assert.ok(full.every((v) => v > 0.8), `the bricks are not where the test expects them: ${full}`)
  const before = await picture()
  await play(all(0))
  assert.equal(await picture(), before, 'music changes masks that do not react')
  const { masks, groups } = await s.save()
  assert.ok([...masks, ...groups].every((o) => o.reaction.mode === 'off'))
  s.ok('nothing reacts until it is told to')

  const preview = (color) =>
    page.locator('.projector canvas').evaluate((c, [r, g, b]) => {
      const pen = new OffscreenCanvas(c.width, c.height).getContext('2d')
      pen.drawImage(c, 0, 0)
      const d = pen.getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 0; i < d.length; i += 4) n += Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 12
      return n / (d.length / 4)
    }, color)
  // One brick has such a color of its own.
  const tones = { bass: [255, 90, 77], mid: [255, 197, 61], treble: [77, 163, 255] }
  const shown = async () => Promise.all(Object.values(tones).map(preview))
  const own = await shown()
  await reaction.getByRole('button', { name: 'Equalizer' }).click()
  assert.equal(await picked(direction), 'Up')
  await page.getByText('Nothing is listening').waitFor()
  await page.waitForTimeout(150)
  const during = await shown()
  assert.ok(during.every((v) => v > 0.015), `the tones are not shown in the preview: ${during}`)
  // As it looks with permission.
  await page.screenshot({ path: `${shots}/20-music.png`, style: '.warning, .warning + .wide { display: none }' })
  assert.equal(await picture(), before, 'the tones are on the projector, or something is dark without music')
  assert.equal(await row('Wall').getByRole('img', { name: 'Reacts to music' }).count(), 1)
  await page.waitForTimeout(2600)
  assert.deepEqual(await shown(), own, 'the tones stay')
  s.ok('an equalizer goes up on a wall of bricks, and shows which brick follows what')

  await play(all(0))
  const quiet = await light(middles)
  assert.ok(quiet.every((v, i) => Math.abs(v / full[i] - 0.1) < 0.02), `10% is left, not ${quiet}`)
  await slider('Light when quiet', 0)
  await play(all(1))
  assert.equal(await picture(), before, 'full light is not the same as no reaction')
  const levels = async (l) => (await play(l), bricks())
  assert.equal(await levels(all(0)), '0000 0000 0000')
  assert.equal(await levels(all(1 / 3)), '0000 0000 1111')
  assert.equal(await levels(all(1 / 2)), '0000 ---- 1111')
  assert.equal(await levels(all(2 / 3)), '0000 1111 1111')
  // With the shifted row there are five columns. Bricks in between listen to parts of two.
  assert.equal(await levels(low(0.2)), '1000 1000 1000')
  assert.equal(await levels(high(0.2)), '000- 0001 0001')
  s.ok('it fills from the bottom, bass on the left, and the brick at the edge is partly lit')

  const turn = (name) => direction.getByRole('button', { name, exact: true }).click()
  await turn('Down')
  assert.equal(await levels(all(1 / 3)), '1111 0000 0000')
  await turn('Right')
  assert.equal(await levels(all(1 / 2)), '11-0 1-00 11-0')
  assert.equal(await levels(low(0.3)), '0000 0000 1111')
  await page.getByRole('group', { name: 'Bass side' }).getByRole('button', { name: 'Top' }).click()
  assert.equal(await levels(low(0.3)), '1111 0000 0000')
  await undo()
  await turn('Left')
  assert.equal(await levels(all(1 / 2)), '00-1 0-11 00-1')
  await turn('From middle')
  assert.equal(await page.getByRole('slider', { name: 'Bands' }).count(), 0)
  const opening = await levels(all(0.5))
  assert.ok(opening[6] === '1' || opening[7] === '1', opening)
  assert.ok(opening.startsWith('0') && opening.endsWith('0'), opening)
  await turn('One by one')
  assert.equal(await page.getByRole('slider', { name: 'Bands' }).inputValue(), '12')
  assert.match(await levels(low(1 / 12)), /^0000 0000 1..0$/)
  assert.equal(await levels(all(0.5)), '---- ---- ----')
  await undo()
  assert.equal(await picked(direction), 'From middle')
  await page.getByRole('button', { name: 'Redo' }).click()
  assert.equal(await picked(direction), 'One by one')
  s.ok('it goes in all six directions, and undo knows them')

  await turn('Up')
  await page.getByRole('button', { name: 'Show the masks in Wall' }).click()
  await row('Brick 20').click()
  await reaction.getByRole('button', { name: 'Not at all' }).click()
  assert.equal(await levels(all(0)), '0000 0000 1000')
  assert.equal(await row('Brick 20').getByRole('img', { name: 'Reacts to music' }).count(), 0)
  await reaction.getByRole('button', { name: 'Own band' }).click()
  await slider('Band', 32)
  assert.equal((await levels(low(0.5))).split(' ')[2][0], '0')
  assert.equal((await levels(high(0.1))).split(' ')[2][0], '1')
  // Something else to show changes nothing about that.
  await row('Brick 21').click()
  await page.locator('.kinds').getByRole('button', { name: 'Color' }).click()
  await play(null)
  full = await light(middles)
  assert.equal(await picked(reaction), 'Like group')
  assert.equal(await levels(all(1 / 3)), '0000 0000 1111')
  assert.equal(await levels(all(0)), '0000 0000 0000')
  s.ok('a brick can go its own way, and one that shows something else still reacts')

  const saved = await s.save()
  const [wallGroup] = saved.groups
  assert.deepEqual(wallGroup.reaction, { mode: 'equalizer', part: 'all', direction: 'up', bands: null, rest: 0, flipped: false })
  assert.equal(saved.masks.find((m) => m.name === 'Brick 20').exception, 31.5 / 32)
  await s.dialogs(s.project)
  await s.menu('Open…')
  await reaction.waitFor()
  await row('Wall').click()
  assert.equal(await picked(reaction), 'Equalizer')
  assert.equal(await levels(all(1 / 3)), '0000 0000 1111')
  // As the app before this one wrote it.
  const old = JSON.parse(readFileSync(s.project, 'utf8'))
  old.version = 15
  delete old.sound
  for (const o of [...old.masks, ...old.groups]) delete o.reaction, delete o.exception
  const oldPath = join(s.work, 'Old.pmap')
  writeFileSync(oldPath, JSON.stringify(old))
  await s.dialogs(oldPath)
  await s.menu('Open…')
  await page.getByText('Old', { exact: true }).waitFor()
  await row('Wall').click()
  await isOff()
  assert.equal(await levels(all(0)), '1111 1111 1111')
  // Saving goes there from now on.
  s.project = oldPath
  s.ok('projects keep it, and older ones open with everything off')

  await reaction.getByRole('button', { name: 'Equalizer' }).click()
  await slider('Light when quiet', 0)
  for (const kind of ['Waves', 'Image', 'Text', 'Color', 'On top']) {
    if (kind === 'Image') await s.dialogs(s.write('Red.png', await solidPicture(page, '#ff0000')))
    if (kind === 'Waves') await page.locator('.tile', { hasText: 'Waves' }).first().click()
    else if (kind === 'On top') {
      await page.locator('.add-clip').getByRole('button', { name: 'On top' }).click()
      await page.locator('.tile', { hasText: 'Waves' }).first().click()
    } else await add(kind === 'Image' ? 'Next' : 'On top', kind)
    await page.waitForTimeout(150)
    await play(all(1))
    assert.ok((await light(middles)).some((v) => v > 0.1), `${kind} is not lit`)
    await play(all(0))
    const dark = await light(middles.filter((_, i) => i !== 9))
    assert.ok(dark.every((v) => v === 0), `${kind} is lit in silence: ${dark}`)
  }
  s.ok('effects, pictures, text and colors all go dark together')

  await step('Mask')
  await button('Ungroup').click()
  await step('Content')
  await row('Brick 00').click()
  assert.equal(await picked(reaction), 'Together')
  await page.getByRole('group', { name: 'Light up with' }).getByRole('button', { name: 'Bass' }).click()
  await play(low(0.2))
  const [bass] = await light([middles[0]])
  await play(high(0.5))
  const [treble] = await light([middles[0]])
  assert.ok(bass > 0.3 && treble === 0, `${bass} with bass, ${treble} with treble`)
  s.ok('masks that leave an equalizer react together, to the part of the music they are told to')

  // The first mask of all, with one more shape: two shapes, one mask.
  await step('Mask')
  await row('Mask 1').click()
  if (await page.getByRole('button', { name: 'Show this mask' }).count()) await page.getByRole('button', { name: 'Show this mask' }).first().click()
  await button('Shape').click()
  for (const [x, y] of [[300, 960], [700, 960], [700, 1100], [300, 1100], [300, 960]]) await s.clickPhoto(x, y)
  await step('Content')
  await row('Mask 1').click()
  await isOff()
  await play(null)
  const asOne = await light([[250, 160], [500, 1030]])
  await button('Make 2 masks and an equalizer').click()
  assert.equal(await picked(reaction), 'Equalizer')
  const { masks: split } = await s.save()
  assert.equal(split.filter((m) => m.name.startsWith('Mask 1.')).length, 2)
  await play(all(1))
  assert.deepEqual((await light([[500, 1030]])).map((v) => v > 0.8), [true])
  assert.ok(asOne[1] > 0.8)
  await undo()
  assert.equal(await row('Mask 1').count(), 1)
  // Mask 1 is behind the bricks. A plain brick in the dark hides it, or lets it through.
  await row('Brick 00').click()
  await play(all(0))
  assert.deepEqual(await light([middles[0]]), [0])
  await page.getByRole('group', { name: 'Dark parts' }).getByRole('button', { name: 'See-through' }).click()
  await play(all(0))
  assert.ok((await light([middles[0]]))[0] > 0.8, 'what is behind a dark brick does not show')
  s.ok('a mask with several shapes becomes an equalizer in one click')

  await page.locator('.music-button').click()
  await slider('Sensitivity', 80)
  await slider('Fade slowly', 20)
  await slider('Delay', 250)
  await page.keyboard.press('Escape')
  assert.deepEqual((await s.save()).sound, { sensitivity: 80, fade: 20, delay: 250 })
  s.ok('sensitivity, fade and delay belong to the project')
})
