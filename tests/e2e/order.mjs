// Which mask is in front, and copies of masks.
import assert from 'node:assert/strict'
import { OFFLINE, Session, colorShare, contentStage } from './helpers.mjs'

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

await new Session().run(async (s) => {
  const { page, projector, share } = await contentStage(s)
  const step = (name) => page.getByRole('navigation').getByRole('button', { name }).click()
  const settle = () => page.waitForTimeout(250)
  const rows = () => page.locator('.mask-list li').allInnerTexts().then((all) => all.map((text) => text.split('\n')[0]))
  const row = (name) => page.locator('.mask-list li', { has: page.locator('.mask-name span', { hasText: new RegExp(`^${name}$`) }) })
  const press = (name, button) => row(name).getByRole('button', { name: button }).click()
  const middle = async (name) => {
    const b = await row(name).locator('.mask-name').boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  /** Drops one row just past another. */
  const dragRow = async (name, onto) => {
    const from = await middle(name)
    const to = await middle(onto)
    await s.drag(from, [to[0], to[1] + Math.sign(to[1] - from[1]) * 6])
    await settle()
  }
  const masks = async () => (await s.save()).masks
  const names = async () => (await masks()).map((m) => m.name)

  // ---- Order ----

  // A box on the wall, drawn after it.
  await step(/Mask/)
  assert.equal(await page.getByText('is in front').count(), 0)
  await page.getByRole('button', { name: 'New mask' }).click()
  await page.getByRole('button', { name: 'Shape' }).click()
  await page.getByRole('button', { name: 'Rectangle' }).click()
  await s.dragPhoto([600, 400], [1000, 700])
  await page.keyboard.press('Escape')
  await page.getByRole('navigation').getByRole('button', { name: /Content/ }).click()
  await settle()
  const [wall, box] = await masks()
  assert.deepEqual(await rows(), ['Mask 2', 'Mask 1'])
  const boxShare = await share(rgb(box.color))
  const wallShare = await share(rgb(wall.color))
  assert.ok(boxShare > 0.03, `the newer mask is not in front (${boxShare})`)

  await dragRow('Mask 1', 'Mask 2')
  assert.deepEqual([await rows(), await names()], [['Mask 1', 'Mask 2'], ['Mask 2', 'Mask 1']])
  assert.ok((await share(rgb(box.color))) < 0.001, 'the mask behind still shows')
  assert.ok(Math.abs((await share(rgb(wall.color))) - wallShare - boxShare) < 0.002)
  await page.getByRole('heading', { name: 'Mask 2 shows' }).waitFor()
  await s.menu('Undo')
  await settle()
  assert.deepEqual(await rows(), ['Mask 2', 'Mask 1'], 'a drag is more than one undo step')
  await row('Mask 2').locator('.mask-name').focus()
  await page.keyboard.press('Alt+ArrowDown')
  await settle()
  assert.deepEqual(await rows(), ['Mask 1', 'Mask 2'])
  await page.keyboard.press('Alt+ArrowUp')
  await settle()
  assert.deepEqual(await masks(), [wall, box])
  s.ok('the mask at the top of the list is in front, and is moved there by dragging or with the keys')

  // ---- Copies ----

  await row('Mask 2').locator('.mask-name').click()
  await page.locator('.tile', { hasText: 'Aurora' }).click()
  await step(/Mask/)
  await page.getByText('The top one is in front.').waitFor()
  await press('Mask 2', 'Duplicate mask')
  await settle()
  assert.deepEqual(await rows(), ['Mask 2 copy', 'Mask 2', 'Mask 1'])
  await row('Mask 2 copy').and(page.locator('.active')).waitFor()
  const [, original, copy] = await masks()
  assert.deepEqual([copy.shapes[0].points, copy.edits, copy.own], [original.shapes[0].points, original.edits, null])
  assert.deepEqual(copy.items[0].content, original.items[0].content)
  assert.ok(copy.color !== original.color && copy.items[0].id !== original.items[0].id && copy.shapes[0].id !== original.shapes[0].id)
  s.ok('a copy lands in front of its mask, with the same shape and content')

  // They can now differ: the copy smaller and red, the one behind green.
  await page.getByRole('slider', { name: 'Grow or shrink edge' }).fill('-20')
  await step(/Content/)
  const plain = async (name, color) => {
    await row(name).locator('.mask-name').click()
    await page.locator('.clip-remove').click()
    await page.locator('.kinds').getByRole('button', { name: 'Color' }).click()
    await page.locator('.panel input[type=color]').fill(color)
    await settle()
  }
  await plain('Mask 2 copy', '#ff0000')
  await plain('Mask 2', '#00ff00')
  const red = await share([255, 0, 0])
  const green = await share([0, 255, 0])
  assert.ok(red > 0.015 && green > 0.004 && red + green < boxShare * 1.05, `red ${red}, green ${green}`)
  assert.deepEqual((await masks()).map((m) => m.grow), [0, 0, -20])
  await dragRow('Mask 2 copy', 'Mask 2')
  assert.ok((await share([255, 0, 0])) < 0.001, 'the smaller copy shows through')
  await s.menu('Undo')
  s.ok('a mask and its copy show different things, one in front of the other')

  // ---- Alignment ----

  await step(/Align/)
  await page.getByRole('button', { name: 'What Mask 2 moves with' }).click()
  await page.getByRole('menuitemradio', { name: 'On its own' }).click()
  await step(/Mask/)
  await press('Mask 2', 'Duplicate mask')
  await settle()
  assert.deepEqual(await rows(), ['Mask 2 copy', 'Mask 2 copy 2', 'Mask 2', 'Mask 1'])
  const [, lead, second] = await masks()
  assert.ok(lead.own && !second.own)
  assert.equal(second.follows, lead.id, 'the copy does not move with the original')
  await press('Mask 2 copy 2', 'Delete mask')
  const { shared } = await s.save()
  await dragRow('Mask 1', 'Mask 2 copy')
  assert.deepEqual((await s.save()).shared, shared, 'the order moved the alignment points')
  await dragRow('Mask 1', 'Mask 2')
  s.ok('a copy of a mask with an alignment of its own moves with it')

  // ---- Groups ----

  await row('Mask 2').locator('.mask-name').click()
  await page.getByRole('button', { name: 'Group masks…' }).click()
  if ((await row('Mask 2').getByRole('checkbox').getAttribute('aria-checked')) !== 'true') await row('Mask 2').getByRole('checkbox').click()
  await row('Mask 2 copy').getByRole('checkbox').click()
  await page.getByRole('button', { name: 'Group these 2' }).click()
  await settle()
  await page.getByRole('button', { name: 'Show the masks in Group 1' }).click()
  assert.deepEqual(await rows(), ['Group 1', 'Mask 2 copy', 'Mask 2', 'Mask 1'])
  await dragRow('Mask 2', 'Mask 2 copy')
  assert.deepEqual(await rows(), ['Group 1', 'Mask 2', 'Mask 2 copy', 'Mask 1'])
  // Past the whole open group, and back.
  const [x, y] = await middle('Mask 1')
  const top = await middle('Group 1')
  await s.drag([x, y], [x, top[1] - 4])
  await settle()
  assert.deepEqual(await rows(), ['Mask 1', 'Group 1', 'Mask 2', 'Mask 2 copy'])
  await press('Group 1', 'Duplicate this group')
  await settle()
  assert.deepEqual(await rows(), ['Mask 1', 'Group 1 copy', 'Group 1', 'Mask 2', 'Mask 2 copy'])
  const saved = await s.save()
  assert.deepEqual(saved.groups.map((g) => saved.masks.filter((m) => m.group === g.id).map((m) => m.name)), [['Mask 2 copy', 'Mask 2'], ['Mask 2 copy', 'Mask 2']])
  const ids = saved.masks.flatMap((m) => [m.id, ...m.items.map((i) => i.id), ...m.shapes.map((o) => o.id)])
  assert.equal(new Set(ids).size, ids.length)
  s.ok('groups are moved and copied as a whole, and masks move within their group')

  assert.deepEqual(s.problems.filter((e) => !/404/.test(e)), [])
  await s.app.close()
  const again = await s.launch(OFFLINE)
  await again.locator('.projector').waitFor()
  await s.dialogs(s.project)
  assert.deepEqual(await s.save(), saved)
  assert.ok((await colorShare(again, rgb(wall.color), '.projector canvas')) > 0.1, 'the mask in front is not shown')
  s.ok('the order is there again after a restart')
})
