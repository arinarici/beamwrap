// Many masks at once: outlines from an SVG, groups, mixed effects, and one picture across a whole group.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { OFFLINE, Session, contentStage, shots } from './helpers.mjs'

/** Left, top, width, height and color of the books on two shelves of a 1600 by 1200 photo. */
const SHELVES = {
  'Top shelf': [
    ['Atlas', 270, 210, 70, 280, '#8c2f2f'], ['Poems', 340, 250, 45, 240, '#d8b24a'], ['Cookbook', 385, 225, 80, 265, '#2f6b52'],
    ['Diary', 465, 270, 40, 220, '#44507a'], ['Comics', 900, 220, 90, 270, '#c4622d'], ['Stars', 990, 200, 60, 290, '#27364f'],
    ['Garden', 1050, 240, 75, 250, '#6f8f3a']
  ],
  'Bottom shelf': [
    ['Box', 300, 640, 240, 230, '#75543a'], ['Maps', 700, 600, 85, 270, '#a33b5c'], ['Music', 785, 620, 60, 250, '#3d7f91'],
    ['Birds', 845, 590, 95, 280, '#cdbf9b'], ['Ships', 1180, 610, 70, 260, '#31455e']
  ]
}

const drawShelf = (page) =>
  page.evaluate((shelves) => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 1200
    const x = c.getContext('2d')
    const rect = (color, ...at) => ((x.fillStyle = color), x.fillRect(...at))
    rect('#cfc7b8', 0, 0, 1600, 1200)
    rect('#7a5434', 200, 150, 1200, 750)
    rect('#b9ac98', 225, 175, 1150, 315)
    rect('#b9ac98', 225, 515, 1150, 355)
    for (const books of Object.values(shelves))
      for (const [, left, top, width, height, color] of books) {
        rect(color, left, top, width, height)
        rect('rgb(255 255 255 / 0.55)', left + 8, top + 26, width - 16, 10)
        rect('rgb(0 0 0 / 0.25)', left + width - 6, top, 6, height)
      }
    return c.toDataURL('image/png').split(',')[1]
  }, SHELVES)

const svg = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1200">${inside}</svg>`
const box = (name, x, y, w, h) => `<polygon id="${name}" points="${x},${y} ${x + w},${y} ${x + w},${y + h} ${x},${y + h}"/>`
const books = svg(
  Object.entries(SHELVES).map(([name, list]) => `<g id="${name}">${list.map((b) => box(...b)).join('')}</g>`).join('')
)

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** The area a color covers on the projector: left, top, right, bottom. Null when it is not there. */
const area = (page, color) =>
  page.locator('canvas').evaluate((c, [r, g, b]) => {
    const ctx = new OffscreenCanvas(c.width, c.height).getContext('2d')
    ctx.drawImage(c, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let [left, top, right, bottom, n] = [c.width, c.height, 0, 0, 0]
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) >= 30) continue
      const x = (i / 4) % c.width
      const y = Math.floor(i / 4 / c.width)
      left = Math.min(left, x), right = Math.max(right, x), top = Math.min(top, y), bottom = Math.max(bottom, y), n++
    }
    return n > 20 ? [left, top, right, bottom] : null
  }, color)

await new Session().run(async (s) => {
  const { page, projector, share } = await contentStage(s, drawShelf)
  let p = page
  const step = (name) => p.getByRole('navigation').getByRole('button', { name }).click()
  const settle = () => p.waitForTimeout(200)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const inList = (name) => p.locator('.mask-list li', { has: p.locator('.mask-name span', { hasText: new RegExp(`^${name}$`) }) })
  const pick = async (name) => {
    await inList(name).locator('.mask-name').click()
    await settle()
  }
  const toast = () => p.locator('.toast.calm')

  // ---- Outlines ----

  await step(/Align/)
  for (const [point, dx, dy] of [['c1', -60, 50], ['c3', 40, -30]]) {
    const at = await p.locator(`.projector [data-point=${point}]`).boundingBox()
    const from = [at.x + at.width / 2, at.y + at.height / 2]
    await s.drag(from, [from[0] + dx, from[1] + dy])
  }
  await step(/Content/)
  await settle()
  const first = (await s.save()).masks[0]
  const aligned = await area(projector, rgb(first.color))
  await s.dropFiles([s.write('Board.svg', Buffer.from(svg(box('Board', 200, 150, 1200, 750))).toString('base64'))])
  await toast().waitFor()
  await settle()
  const [guide, board] = (await s.save()).masks
  assert.deepEqual([guide.visible, board.name, board.follows, board.group], [false, 'Board', null, null])
  const landed = await area(projector, rgb(board.color))
  assert.ok(aligned && landed && aligned.every((v, i) => Math.abs(v - landed[i]) <= 1), `${aligned} became ${landed}`)
  assert.equal(await area(projector, rgb(guide.color)), null, 'the mask that lined things up still covers them')
  await s.menu('Undo')
  await settle()
  assert.deepEqual((await s.save()).masks, [first])
  assert.equal(await toast().count(), 0)
  s.ok('an outline from an SVG lands where the aligned mask was, which hides itself; one undo takes it back')

  const file = s.write('Books.svg', Buffer.from(books).toString('base64'))
  await s.dropFiles([file], { type: 'dragover' })
  assert.match(await p.locator('.over').innerText(), /Drop to make masks/)
  await s.dropFiles([file])
  await toast().waitFor()
  assert.match(await toast().innerText(), /Made 12 masks in 2 groups\. Mask 1 only lined things up, so it is hidden now\./)
  const made = await s.save()
  assert.deepEqual(made.groups.map((g) => g.name), ['Top shelf', 'Bottom shelf'])
  assert.equal(made.masks.filter((m) => m.group === made.groups[0].id).length, 7)
  assert.equal(new Set(made.masks.slice(1, 11).map((m) => m.color)).size, 10)
  assert.equal(await p.locator('.mask-list li').count(), 3, 'the groups are not folded')
  await button('Dismiss').click()
  await p.screenshot({ path: `${shots}/12-outlines.png` })
  s.ok('a drawing of twelve books becomes named masks in two groups')

  await p.evaluate((text) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }))
  }, svg('<circle id="Plate" cx="620" cy="400" r="60"/>'))
  await settle()
  assert.equal((await s.save()).masks.at(-1).name, 'Plate')
  await s.menu('Undo')
  await s.dropFiles([s.write('Empty.svg', Buffer.from(svg('<text>Hello</text>')).toString('base64'))])
  assert.match(await p.locator('.toast[role=alert]').innerText(), /no outlines/)
  await button('Dismiss').click()
  s.ok('an SVG can be pasted, and one without outlines says so')

  // The real clipboard belongs to whoever runs this.
  await p.evaluate(() => {
    window.copied = []
    navigator.clipboard.write = async ([item]) => {
      const type = item.types[0]
      const blob = await item.getType(type)
      window.copied.push(type.startsWith('image') ? { type, width: (await createImageBitmap(blob)).width } : { type, text: await blob.text() })
    }
  })
  const importer = p.locator('.outlines-dialog')
  const importFile = async (bring) => {
    await button('Import SVG…').click()
    await bring(join(s.work, 'Empty.svg'))
    assert.match(await importer.getByRole('alert').innerText(), /no outlines/)
    const before = (await s.save()).masks.length
    await bring(file)
    await importer.waitFor({ state: 'detached' })
    await settle()
    assert.equal((await s.save()).masks.length, before + 12)
    await s.menu('Undo')
    await settle()
  }
  await importFile(async (path) => {
    const chooser = p.waitForEvent('filechooser')
    await button('Choose SVG file…').click()
    await (await chooser).setFiles(path)
  })
  await importFile(async (path) => {
    await s.dropFiles([path], { type: 'dragover', on: '.outlines-dialog' })
    await p.locator('.drop-file.over').waitFor()
    assert.equal(await p.locator('.drop-overlay').count(), 0, 'the window reacts behind the dialog')
    await s.dropFiles([path], { on: '.outlines-dialog' })
  })
  s.ok('Import SVG takes a chosen file or one dropped on it, and says when it has no outlines')

  await button('Import SVG…').click()
  const textDrag = await importer.evaluate((dialog) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.setData('text/plain', 'every cup')
    return dialog.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }))
  })
  await settle()
  assert.ok(textDrag && !(await p.locator('.drop-file.over').count()), 'dragged text is taken for a file')
  await button('Copy photo').click()
  await button('Copied ✓').waitFor()
  await p.getByRole('textbox', { name: 'What to outline' }).fill('every cup')
  await button('Copy request').click()
  await button('Copied ✓').waitFor()
  const [photo, request] = await p.evaluate(() => window.copied)
  assert.deepEqual(photo, { type: 'image/png', width: 1600 })
  assert.ok(request.text.includes('Outline every cup in it') && request.text.includes('viewBox="0 0 1600 1200"'), request.text)
  const ruler = join(s.work, 'Ruler.jpg')
  await s.app.evaluate(({ dialog }, filePath) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath })), ruler)
  await button('Save photo…').click()
  for (let i = 0; i < 200 && !(existsSync(ruler) && statSync(ruler).size); i++) await p.waitForTimeout(50)
  assert.deepEqual([...readFileSync(ruler).subarray(0, 2)], [0xff, 0xd8])
  await s.dialogs(ruler)
  const answer = p.getByRole('textbox', { name: 'Paste the answer here' })
  await answer.fill('Sorry, I cannot see any cups.')
  assert.match(await p.locator('.outlines-dialog [role=status]').innerText(), /no outlines/)
  assert.ok(await button('Make masks').isDisabled())
  await answer.fill(`Here it is:\n\`\`\`svg\n${svg(box('Cup', 560, 400, 60, 80) + box('Mug', 640, 400, 60, 80))}\n\`\`\``)
  await p.screenshot({ path: `${shots}/13-ask-an-ai.png` })
  await button('Make 2 masks').click()
  await p.locator('.outlines-dialog').waitFor({ state: 'detached' })
  await settle()
  const cups = await s.save()
  assert.deepEqual([cups.masks.length, cups.groups.at(-1).name], [15, 'Group 1'])
  await s.menu('Undo')
  await settle()
  s.ok('the dialog hands over the photo and the request, and turns the answer into masks')

  // ---- Groups in Mask and Align ----

  await pick('Top shelf')
  await p.getByRole('slider', { name: 'Grow or shrink edge' }).fill('5')
  await p.getByRole('textbox', { name: 'Group name' }).fill('Novels')
  await inList('Novels').getByRole('button', { name: 'Hide all of these masks' }).click()
  await settle()
  const edited = await s.save()
  const novels = edited.masks.filter((m) => m.group === edited.groups[0].id)
  assert.ok(novels.length === 7 && novels.every((m) => m.grow === 5 && !m.visible))
  assert.ok(edited.masks.filter((m) => m.group === edited.groups[1].id).every((m) => m.grow === 0 && m.visible))
  await inList('Novels').getByRole('button', { name: 'Show all of these masks' }).click()
  await p.getByRole('slider', { name: 'Grow or shrink edge' }).fill('0')
  s.ok('a group has one name, one eye and one edge slider')

  await button('Group masks…').click()
  assert.ok(await button('Choose two or more').isDisabled())
  await s.clickPhoto(320, 700)
  await s.clickPhoto(1200, 700)
  await s.clickPhoto(300, 300)
  await s.clickPhoto(300, 300)
  await settle()
  await button('Group these 2').click()
  await settle()
  const grouped = await s.save()
  const [, bottom, pair] = grouped.groups
  assert.deepEqual(grouped.masks.filter((m) => m.group === pair.id).map((m) => m.name), ['Box', 'Ships'])
  assert.equal(grouped.masks.filter((m) => m.group === bottom.id).length, 3)
  await button('Choose its masks…').click()
  await p.getByRole('checkbox', { name: /Bottom shelf/ }).click()
  await button('Group these 5').click()
  await settle()
  const joined = await s.save()
  assert.deepEqual(joined.groups.map((g) => g.name), ['Novels', 'Group 1'], 'an empty group was kept')
  s.ok('masks are grouped by clicking them in the photo, and a group can take in another')

  await step(/Align/)
  const moves = async (name, choice) => {
    await p.getByRole('button', { name: `What ${name} moves with` }).click()
    await p.getByRole('menuitemradio', { name: choice }).click()
    await settle()
  }
  await moves('Novels', 'On its own')
  const apart = (await s.save()).masks
  assert.deepEqual(apart.filter((m) => m.own).map((m) => m.name), ['Atlas'])
  assert.equal(apart.filter((m) => m.follows === apart[1].id).length, 6)
  const [topLeft, , bottomRight] = apart[1].own.src
  assert.ok(Math.abs(topLeft.x - 270) < 3 && Math.abs(bottomRight.x - 1125) < 3, 'the points are not around the whole group')
  await moves('Group 1', 'With Atlas')
  assert.equal((await s.save()).masks.filter((m) => m.follows === apart[1].id).length, 11)
  for (let i = 0; i < 2; i++) await s.menu('Undo')
  await settle()
  assert.ok((await s.save()).masks.every((m) => !m.own && !m.follows))
  s.ok('a group is told what to move with in one go')

  // ---- Groups in Content ----

  await step(/Content/)
  await pick('Novels')
  await button('A different effect on each').click()
  await settle()
  const mixed = await s.save()
  const { mix } = mixed.groups[0].items[0].content
  assert.ok(Number.isInteger(mix) && mixed.masks.every((m) => !m.items.length))
  await button('Shuffle again').click()
  await p.getByRole('slider', { name: 'Speed' }).fill('80')
  await settle()
  const shuffledAgain = (await s.save()).groups[0].items[0].content
  assert.ok(shuffledAgain.mix !== mix && shuffledAgain.speed === 80)
  await pick('Group 1')
  await button('A different effect on each').click()
  await p.waitForTimeout(900)
  await p.mouse.move(5, 300)
  await p.screenshot({ path: `${shots}/14-groups.png` })
  await projector.screenshot({ path: `${shots}/15-projector-groups.png` })
  s.ok('every mask of a group gets a different effect, with the same sliders')

  const halves = await p.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 400, height: 200 })
    const x = c.getContext('2d')
    for (const [i, color] of ['#ff0000', '#0000ff'].entries()) (x.fillStyle = color), x.fillRect(i * 200, 0, 200, 200)
    return c.toDataURL('image/png').split(',')[1]
  })
  await pick('Novels')
  await button('Remove Mixed effects').click()
  await s.dialogs(s.write('Halves.png', halves))
  await button('Image').click()
  await p.locator('.picture-outline').waitFor()
  await settle()
  const [RED, BLUE] = [[255, 0, 0], [0, 0, 255]]
  const each = [await area(projector, RED), await area(projector, BLUE)]
  assert.ok(each[1][0] < each[0][0] + 80, `not every book has both halves: ${each}`)
  await button('One across all').click()
  await settle()
  const whole = [await area(projector, RED), await area(projector, BLUE)]
  assert.ok(whole[0][2] < whole[1][0], `the picture is not spread over the group: ${whole}`)
  assert.ok((await s.save()).groups[0].whole)
  s.ok('a picture fills each mask, or is spread once over the whole group')

  // The same with pasted code: red on the left, blue on the right.
  await button('Remove Halves').click()
  await button('Add your own…').click()
  await p.getByRole('textbox', { name: 'Paste the code here' }).fill(
    'vec3 effect(vec2 uv, vec2 p, float t, float edge) { return uv.x < 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0); }'
  )
  await button('Add effect').click()
  await p.getByRole('slider', { name: 'Speed' }).waitFor()
  await p.waitForTimeout(400)
  const once = [await area(projector, RED), await area(projector, BLUE)]
  assert.ok(once[0][2] < once[1][0], `the code is not spread over the group: ${once}`)
  await button('In each mask').click()
  await settle()
  const repeated = [await area(projector, RED), await area(projector, BLUE)]
  assert.ok(repeated[1][0] < repeated[0][0] + 80, `not every book has the whole effect: ${repeated}`)
  assert.equal((await s.save()).groups[0].items[0].content.kind, 'shader')
  for (let i = 0; i < 3; i++) await s.menu('Undo')
  await settle()
  assert.deepEqual([await area(projector, RED), await area(projector, BLUE)], whole)
  s.ok('pasted code runs on every mask of a group, or once across it')

  await button('Show the masks in Novels').click()
  await pick('Atlas')
  await button('Give it something of its own').click()
  await button('Color').click()
  await settle()
  const own = await s.save()
  assert.deepEqual(own.masks.filter((m) => m.items.length).map((m) => m.name), ['Atlas'])
  const without = await area(projector, RED)
  assert.ok(without[0] > whole[0][0] + 20, 'the mask still shows what the group shows')
  await pick('Novels')
  await p.getByText('1 mask shows something of its own.').waitFor()
  await button('Show this on all of them').click()
  await settle()
  assert.deepEqual(await area(projector, RED), whole[0])
  await pick('Poems')
  await button('Give it something of its own').click()
  await button('Start with what Novels shows').click()
  await settle()
  assert.deepEqual((await s.save()).masks[2].items[0].content, own.groups[0].items[0].content)
  await button('Show the same as Novels').click()
  await settle()
  assert.ok((await s.save()).masks.every((m) => !m.items.length))
  s.ok('one mask can show something of its own, and go back')

  await step(/Mask/)
  await pick('Group 1')
  await button('Ungroup').click()
  await settle()
  const loose = (await s.save()).masks.filter((m) => m.items.length)
  assert.equal(loose.length, 5)
  assert.ok(loose.every((m) => m.items[0].content.kind === 'effect' && !('mix' in m.items[0].content)))
  assert.ok(new Set(loose.map((m) => m.items[0].content.effect)).size > 3)
  s.ok('masks keep what they show when their group ends')

  const before = await share(RED)
  const saved = await s.save()
  assert.equal(saved.version, 11)
  assert.deepEqual(s.problems, [])
  await s.app.close()
  p = await s.launch(OFFLINE)
  await p.locator('.projector').waitFor()
  const reopened = await s.openPreview()
  await reopened.locator('canvas').waitFor()
  await p.waitForTimeout(500)
  assert.deepEqual((await s.dialogs(ruler), await s.save()).groups, saved.groups)
  const after = await area(reopened, RED)
  assert.ok(before > 0.005 && after, 'the group shows nothing after a restart')
  assert.deepEqual(s.problems, [])
  s.ok('groups come back after a restart')
})
