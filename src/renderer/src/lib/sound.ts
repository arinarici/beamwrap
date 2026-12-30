import { hear, loudness, newEar } from '../../../shared/bands'
import type { SoundSource } from '../../../shared/types'
import { set, useStore } from '../store'
import type { Sound } from '../store'

/** Made for speech, these would take the music away. */
const PLAIN = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
/** Decibels below which there is no music. A microphone always hears the room. */
const FLOOR: Record<SoundSource, number> = { mac: -100, microphone: -68 }
/** Seconds without any music before saying so. */
const PATIENCE = 3

/** Ends what is running now. */
let end: (() => void) | null = null
/** Counts the starts, so that a slow one does not take over from a newer one. */
let latest = 0

const listeners = new Set<(levels: number[]) => void>()

/** Calls back many times a second with how much each band is lit, 0..1. */
export function onLevels(fn: (levels: number[]) => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

const put = (patch: Partial<Sound>): void => set({ sound: { ...useStore.getState().sound, ...patch } })

/** The sound this Mac plays, or null without permission. */
async function macSound(): Promise<MediaStreamTrack | null> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: PLAIN })
  for (const t of stream.getVideoTracks()) t.stop()
  return stream.getAudioTracks()[0] ?? null
}

async function microphone(): Promise<MediaStreamTrack | null> {
  if (!(await window.api.askMicrophone())) return null
  return (await navigator.mediaDevices.getUserMedia({ audio: PLAIN })).getAudioTracks()[0]
}

export function stopSound(): void {
  latest++
  end?.()
  end = null
  put({ state: 'off', hears: 'waiting' })
}

/** Starts listening, or listens to something else. The sound is measured here and goes nowhere. */
export async function startSound(wanted: SoundSource): Promise<void> {
  const source = wanted === 'mac' && !(await window.api.canHearMac()) ? 'microphone' : wanted
  stopSound()
  const mine = latest
  put({ source, state: 'starting', instead: source !== wanted })
  try {
    const track = await (source === 'mac' ? macSound() : microphone())
    if (mine !== latest) return track?.stop()
    // Without permission there is no error: the track has just ended, now or in a moment.
    if (track?.readyState !== 'live') return put({ state: 'denied' })
    listen(track, source)
    put({ state: 'on' })
  } catch (e) {
    if (mine !== latest) return
    const name = e instanceof DOMException ? e.name : ''
    if (name !== 'NotAllowedError' && name !== 'NotFoundError') console.warn('No sound', e)
    put({ state: name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'missing' : 'failed' })
  }
}

function listen(track: MediaStreamTrack, source: SoundSource): void {
  // Without an output, so that the sound cannot be heard twice.
  const context = new AudioContext({ sinkId: { type: 'none' } } as AudioContextOptions)
  const analyser = new AnalyserNode(context, { fftSize: 4096, smoothingTimeConstant: 0 })
  context.createMediaStreamSource(new MediaStream([track])).connect(analyser)
  const spectrum = new Float32Array(analyser.frequencyBinCount)
  let ear = newEar()
  let last = performance.now()
  let heardAt = last
  let hasHeard = false

  const measure = (): void => {
    const now = performance.now()
    analyser.getFloatFrequencyData(spectrum)
    const loud = loudness(spectrum, context.sampleRate)
    ear = hear(ear, loud, (now - last) / 1000, FLOOR[source])
    last = now
    if (loud.some((d) => d > FLOOR[source])) {
      heardAt = now
      hasHeard = true
    }
    const hears = now - heardAt > PATIENCE * 1000 ? 'nothing' : hasHeard ? 'music' : 'waiting'
    if (hears !== useStore.getState().sound.hears) put({ hears })
    for (const fn of listeners) fn(ear.levels)
  }
  const timer = setInterval(measure, 1000 / 60)

  end = () => {
    clearInterval(timer)
    track.onended = null
    track.stop()
    void context.close()
    for (const fn of listeners) fn(newEar().levels)
  }
  track.onended = () => {
    // It worked before, so this is another loudspeaker or microphone, not a missing permission.
    if (hasHeard) return void startSound(source)
    stopSound()
    put({ state: 'denied' })
  }
}
