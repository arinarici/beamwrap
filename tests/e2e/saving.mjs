// When a project counts as changed, and when it does not.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { OFFLINE, Session, drawPhoto } from './helpers.mjs'

await new Session().run(async (s) => {
  const page = await s.launch(OFFLINE)
  const settle = () => page.waitForTimeout(250)
  const isUnsaved = async () => (await settle(), (await page.locator('header .unsaved').count()) > 0)
  /** Answers the question about unsaved changes, and counts how often it is asked. */
  await s.app.evaluate(({ dialog }) => {
    globalThis.asked = 0
    dialog.showMessageBox = async () => (globalThis.asked++, { response: 0 })
  })
  const asked = () => s.app.evaluate(() => globalThis.asked)
  await s.dialogs(s.write('Guitar.png', await drawPhoto(page)))
  await page.getByRole('button', { name: 'Choose photo…' }).click()
  await page.locator('.mask-surface').waitFor()
  await page.getByRole('button', { name: 'Shape' }).click()
  await page.getByRole('button', { name: 'Rectangle' }).click()
  await s.dragPhoto([100, 100], [500, 400])
  assert.ok(await isUnsaved())
  await s.save()
  assert.ok(!(await isUnsaved()))
  await page.getByRole('button', { name: 'New mask' }).click()
  assert.ok(await isUnsaved())
  await s.menu('Undo')
  assert.ok(!(await isUnsaved()), 'undone, the project still counts as changed')
  s.ok('a project is unsaved after a change, and no longer once that is undone')

  const projector = await s.openPreview()
  assert.ok(!(await isUnsaved()), 'opening the preview counts as a change')
  await s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() !== '' && w.webContents.getURL().includes('output'))?.setSize(700, 700))
  assert.ok(!(await isUnsaved()), 'resizing the preview counts as a change')
  await projector.close()
  assert.ok(!(await isUnsaved()), 'closing the preview counts as a change')
  await s.dialogs(s.project)
  await s.menu('Open…')
  await settle()
  assert.equal(await asked(), 0, 'it asks about unsaved changes when there are none')
  assert.ok(!(await isUnsaved()))
  s.ok('opening, resizing and closing the projector window is no change, and nothing is asked')

  await page.getByRole('navigation').getByRole('button', { name: /Mask/ }).click()
  await page.getByRole('button', { name: 'New mask' }).click()
  await settle()
  await s.menu('Open…')
  await settle()
  assert.equal(await asked(), 1)
  s.ok('real changes are asked about before another project opens')

  // Fire is no longer offered, and Snow was in no version that was published.
  const old = await s.save()
  const shows = (effect) => ({
    id: effect, duration: 10, transition: 'fade', layer: 0,
    content: { kind: 'effect', effect, color: '#ff5a14', speed: 50, intensity: 50, size: 50 }
  })
  old.masks[0].items = [shows('fire'), shows('snow')]
  writeFileSync(s.project, JSON.stringify(old))
  await s.menu('Open…')
  await settle()
  const opened = await s.save()
  assert.deepEqual(opened.masks[0].items.map((i) => i.content.effect), ['fire', 'waves'])
  assert.deepEqual(s.problems, [])
  s.ok('a project keeps effects that are no longer offered, and opens with ones that are unknown')
})
