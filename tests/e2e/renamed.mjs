// Someone who used the app under its old name finds their work in the new one. Uses a made-up home folder.
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import { OFFLINE, Session, cache, drawPhoto, executablePath, packaged } from './helpers.mjs'

const home = realpathSync(mkdtempSync(join(tmpdir(), 'pm-e2e-home-')))
const support = join(home, 'Library/Application Support')
const old = join(support, 'Projection Mapper')
mkdirSync(old, { recursive: true })

/** Work from before, made with the app itself. */
await new Session().run(async (s) => {
  const page = await s.launch(OFFLINE)
  await s.dialogs(s.write('Guitar.png', await drawPhoto(page)))
  await page.getByRole('button', { name: 'Choose photo…' }).click()
  await page.locator('.mask-surface').waitFor()
  await page.getByRole('button', { name: 'Shape' }).click()
  await page.getByRole('button', { name: 'Rectangle' }).click()
  await s.dragPhoto([100, 100], [500, 400])
  await s.save()
  cpSync(s.project, join(old, 'autosave.pmap'))
})
writeFileSync(join(old, 'effects.json'), '{"kept":"as it is"}')
if (existsSync(cache)) cpSync(cache, join(old, 'models'), { recursive: true })

const launch = async () => {
  const app = await _electron.launch({ executablePath, args: [...(packaged ? [] : ['.']), OFFLINE], env: { ...process.env, CFFIXED_USER_HOME: home } })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  const folder = await app.evaluate(({ app }) => app.getPath('userData'))
  assert.equal(realpathSync(folder), join(support, 'Beamwrap'), 'the test is not in its own home folder')
  return { app, page }
}
try {
  const before = readFileSync(join(old, 'autosave.pmap'), 'utf8')
  let { app, page } = await launch()
  await page.locator('.mask-surface').waitFor()
  await page.getByRole('button', { name: 'Delete mask' }).waitFor()
  assert.equal(await page.locator('.model-bar').count(), 0, 'the models are downloaded again')
  assert.ok(existsSync(join(support, 'Beamwrap/effects.json')))
  console.log('  ok work, effects and models from under the old name are there')
  await page.getByRole('button', { name: 'Delete mask' }).click()
  await page.waitForTimeout(100)
  await app.close()
  ;({ app, page } = await launch())
  await page.locator('.mask-surface').waitFor()
  await page.waitForTimeout(300)
  assert.equal(await page.getByRole('button', { name: 'Delete mask' }).count(), 0, 'old work came back over the new')
  await app.close()
  assert.equal(readFileSync(join(old, 'autosave.pmap'), 'utf8'), before)
  console.log('  ok it happens once, and the old folder stays as it was')
} finally {
  rmSync(home, { recursive: true, force: true })
}
