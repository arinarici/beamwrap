// Listening to music. The sound is made up: no permission is asked for, and nothing is played.
import assert from 'node:assert/strict'
import { Session, contentStage } from './helpers.mjs'

/** Replaces what the Mac and its microphone would give. `window.fake` says what they do next. */
const fakeSound = (page) =>
  page.evaluate(() => {
    const context = new AudioContext({ sinkId: { type: 'none' } })
    const tone = new OscillatorNode(context, { frequency: 80 })
    tone.start()
    window.fake = { asked: [], tracks: [], volume: 0.3, permission: true, fail: null }
    const give = (kind) => async (constraints) => {
      const { fake } = window
      fake.asked.push({ kind, constraints })
      if (fake.fail) throw new DOMException('made up', fake.fail)
      fake.gain = new GainNode(context, { gain: fake.volume })
      const out = new MediaStreamAudioDestinationNode(context)
      tone.connect(fake.gain).connect(out)
      const [sound] = out.stream.getAudioTracks()
      if (!fake.permission) sound.stop()
      fake.tracks.push(sound)
      const picture = kind === 'mac' ? document.createElement('canvas').captureStream().getVideoTracks() : []
      fake.tracks.push(...picture)
      return new MediaStream([sound, ...picture])
    }
    navigator.mediaDevices.getDisplayMedia = give('mac')
    navigator.mediaDevices.getUserMedia = give('microphone')
  })

/** How high the bars stand at a share of the panel's width, 0..1. */
const barAt = (page, share) =>
  page.locator('.heard canvas').evaluate((c, share) => {
    const x = Math.floor(share * 32) * (c.width / 32) + 2
    const { data } = c.getContext('2d').getImageData(x, 0, 1, c.height)
    let lit = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 200) lit++
    return lit / c.height
  }, share)

await new Session().run(async (s) => {
  const { page, projector } = await contentStage(s)
  await fakeSound(page)
  await s.app.evaluate(({ ipcMain, shell }) => {
    globalThis.opened = []
    globalThis.mayUseMicrophone = true
    globalThis.isNew = true
    shell.openExternal = async (url) => void globalThis.opened.push(url)
    ipcMain.removeHandler('sound:askMicrophone')
    ipcMain.handle('sound:askMicrophone', () => globalThis.mayUseMicrophone)
    ipcMain.removeHandler('sound:canHearMac')
    ipcMain.handle('sound:canHearMac', () => globalThis.isNew)
  })
  const panel = page.locator('.music-panel')
  const button = (name) => panel.getByRole('button', { name })
  const says = (text) => panel.getByRole('status').or(panel.getByRole('alert')).filter({ hasText: text }).waitFor()
  const live = () => page.evaluate(() => window.fake.tracks.filter((t) => t.readyState === 'live').map((t) => t.kind))
  const asked = () => page.evaluate(() => window.fake.asked.map((a) => a.kind))
  const until = async (test, what) => {
    for (const end = Date.now() + 5000; Date.now() < end; await page.waitForTimeout(30)) if (await test()) return
    assert.fail(what)
  }
  const before = JSON.stringify((await s.save()).masks)

  await page.getByRole('button', { name: 'Music' }).click()
  await panel.waitFor()
  assert.deepEqual(await asked(), [], 'it listened before it was told to')
  await button('Start listening').click()
  await says('Hearing the music')
  await until(async () => (await barAt(page, 0.13)) > 0.8, 'the bass is not lit')
  // The click when it begins has every tone in it.
  await until(async () => (await barAt(page, 0.9)) < 0.05, 'there is treble in a low tone')
  assert.deepEqual(await live(), ['audio'], 'the picture was kept')
  const [{ constraints }] = await page.evaluate(() => window.fake.asked)
  assert.deepEqual(constraints.audio, { echoCancellation: false, noiseSuppression: false, autoGainControl: false })
  s.ok('the bars show the low tone this Mac plays')

  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await until(() => page.locator('.music-button canvas').evaluate((c) => c.getContext('2d').getImageData(1, 2, 1, 1).data[3] > 200), 'the button shows no music')
  const mode = () => page.locator('.mode [aria-pressed="true"]').innerText()
  const shown = await mode()
  await page.getByRole('button', { name: 'Music' }).click()
  await button('Microphone').focus()
  await page.keyboard.press(' ')
  await until(async () => (await asked()).length === 2, 'the microphone was not opened')
  assert.equal(await mode(), shown, 'Space reached what is behind the panel')
  await says('Hearing the music')
  assert.deepEqual(await live(), ['audio'], 'both sources are open')
  assert.deepEqual(await asked(), ['mac', 'microphone'])
  s.ok('the panel can be closed, and the microphone takes over')

  await page.evaluate(() => (window.fake.gain.gain.value = 0))
  await says('Nothing to hear yet')
  await until(async () => (await barAt(page, 0.13)) < 0.05, 'the bars stay up in silence')
  await page.evaluate(() => (window.fake.gain.gain.value = 0.02))
  await says('Hearing the music')
  await until(async () => (await barAt(page, 0.13)) > 0.8, 'quiet music is not lit')
  s.ok('silence is noticed, and quiet music lights up as well')

  // As when headphones are plugged in.
  await page.evaluate(() => window.fake.tracks.findLast((t) => t.readyState === 'live').dispatchEvent(new Event('ended')))
  await until(async () => (await asked()).length === 3, 'it did not go on by itself')
  await says('Hearing the music')
  await button('Stop listening').click()
  await button('Start listening').waitFor()
  assert.deepEqual(await live(), [], 'it still listens')
  assert.ok((await barAt(page, 0.13)) < 0.05, 'the bars stay up')
  s.ok('it goes on when the device changes, and stops completely')

  await button('This Mac').click()
  assert.equal((await asked()).length, 3, 'choosing a source started it')
  await page.evaluate(() => (window.fake.permission = false))
  await button('Start listening').click()
  await says('macOS does not let this app hear')
  await button('Open System Settings').click()
  await page.evaluate(() => Object.assign(window.fake, { permission: true, volume: 0 }))
  await button('Try again').click()
  await says('Listening…')
  assert.equal(await panel.getByText('Hearing the music').count(), 0, 'it says it hears silence')
  await page.evaluate(() => window.fake.tracks.findLast((t) => t.readyState === 'live').dispatchEvent(new Event('ended')))
  await says('macOS does not let this app hear')
  await s.app.evaluate(() => void (globalThis.mayUseMicrophone = false))
  await button('Microphone').click()
  await says('macOS does not let this app use the microphone')
  await button('Open System Settings').click()
  assert.deepEqual(
    (await s.app.evaluate(() => globalThis.opened)).map((u) => u.split('?')[1]),
    ['Privacy_AudioCapture', 'Privacy_Microphone']
  )
  s.ok('without permission it says so and opens the right settings')

  await s.app.evaluate(() => void (globalThis.mayUseMicrophone = true))
  await page.evaluate(() => Object.assign(window.fake, { volume: 0.3, fail: 'NotFoundError' }))
  await button('Try again').click()
  await says('There is no microphone')
  await page.evaluate(() => (window.fake.fail = null))
  await s.app.evaluate(() => void (globalThis.isNew = false))
  await button('This Mac').click()
  await panel.getByText('needs macOS 14.2').waitFor()
  await says('Hearing the music')
  assert.equal((await asked()).at(-1), 'microphone')
  await button('Stop listening').click()
  s.ok('a missing microphone and an older macOS are dealt with')

  assert.equal(JSON.stringify((await s.save()).masks), before, 'listening changed the project')
  assert.ok(await projector.locator('canvas').isVisible())
  s.ok('the project and the projector are left alone')

  // The mask itself: lit by a tone, dark in silence.
  await page.keyboard.press('Escape')
  await s.app.evaluate(() => void (globalThis.isNew = true))
  const reaction = page.getByRole('group', { name: 'React to music' })
  const react = (name) => reaction.getByRole('button', { name }).click()
  /** The brightest there is, 0..1. */
  const top = (on) =>
    on.locator('canvas').first().evaluate((c) => {
      const pen = new OffscreenCanvas(c.width, c.height).getContext('2d')
      pen.drawImage(c, 0, 0)
      const { data } = pen.getImageData(c.width / 2 - 20, c.height / 2 - 60, 40, 40)
      return data.reduce((most, v, i) => (i % 4 === 3 ? most : Math.max(most, v)), 0) / 255
    })
  const windows = [projector, page.locator('.projector')]
  const both = async (test, what) => until(async () => (await Promise.all(windows.map(top))).every(test), what)
  const times = (await asked()).length
  assert.equal(await page.locator('.music-button canvas').count(), 0)
  await react('Together')
  await until(async () => (await asked()).length === times + 1, 'it does not listen by itself')
  await page.getByRole('group', { name: 'Light up with' }).getByRole('button', { name: 'Bass' }).click()
  // One tone is only a part of the bass.
  await both((v) => v > 0.8, 'the tone does not light the mask')
  await page.evaluate(() => (window.fake.gain.gain.value = 0))
  await both((v) => v > 0.05 && v < 0.15, 'silence leaves more or less than 10%')
  await page.getByText('There is no music to hear').waitFor()
  await page.getByRole('slider', { name: 'Light when quiet' }).fill('0')
  await both((v) => v === 0, 'there is light left')
  s.ok('a mask that reacts starts the listening, and follows the sound in both windows')

  // Both windows show it as late as they are told to.
  const wait = async () => {
    const levels = projector.evaluate(() => {
      return new Promise((done) => {
        const off = window.api.onToOutput((m) => m.type === 'sound' && m.levels?.[6] > 0.5 && (off(), done(performance.timeOrigin + performance.now())))
        setTimeout(() => (off(), done(NaN)), 4000)
      })
    })
    await page.waitForTimeout(100)
    const began = await page.evaluate(() => {
      window.fake.gain.gain.value = 0.3
      return performance.timeOrigin + performance.now()
    })
    const took = (await levels) - began
    await page.evaluate(() => (window.fake.gain.gain.value = 0))
    await both((v) => v === 0, 'it does not go dark again')
    return took
  }
  const quick = await wait()
  await page.locator('.music-button').click()
  await page.getByRole('slider', { name: 'Delay' }).fill('500')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  const late = await wait()
  assert.ok(quick < 400 && late - quick > 350 && late - quick < 700, `${quick} ms, and ${late} ms with 500 ms of delay`)
  s.ok(`the light can wait for the loudspeakers (${Math.round(quick)} ms, then ${Math.round(late)} ms)`)

  await react('Off')
  await until(async () => (await live()).length === 0, 'it goes on listening for nothing')
  await both((v) => v > 0.95, 'a mask that does not react is not lit')
  await s.menu('Undo')
  await until(async () => (await live()).length === 1, 'undo brings the reaction back, but not the listening')
  await page.locator('.music-button').click()
  await button('Stop listening').click()
  await page.keyboard.press('Escape')
  await both((v) => v > 0.95, 'the mask is dark though nothing listens')
  await page.getByText('Nothing is listening').waitFor()
  assert.deepEqual(s.problems, [])
  s.ok('it stops when nothing reacts, and without listening everything is lit')
})
