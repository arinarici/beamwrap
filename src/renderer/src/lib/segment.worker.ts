import { AutoProcessor, RawImage, SamModel, Tensor, env } from '@huggingface/transformers'
import mjsUrl from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url'
import wasmUrl from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url'
import { SEGMENT_MODEL } from '../../../shared/models'
import type { Click } from '../../../shared/types'

// Everything comes from this machine: the runtime from the app bundle, the
// model from the folder the app downloaded it to.
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = 'models://local/'
env.useBrowserCache = false
env.useWasmCache = false
env.backends.onnx.wasm!.wasmPaths = {
  mjs: new URL(mjsUrl, self.location.href).href,
  wasm: new URL(wasmUrl, self.location.href).href
}

export type SegmentRequest =
  | { type: 'photo'; pixels: Uint8ClampedArray; width: number; height: number }
  | { type: 'clicks'; id: number; clicks: Click[] }

export type SegmentReply =
  | { type: 'photo-ready' }
  | { type: 'guesses'; id: number; masks: Uint8Array[]; scores: number[] }
  | { type: 'error'; id: number | null; message: string }

/* eslint-disable @typescript-eslint/no-explicit-any -- transformers.js processors are untyped */
let engine: Promise<{ model: any; processor: any }> | null = null
let encoded: { embeddings: any; original: any; reshaped: any } | null = null

async function loadModel(): Promise<any> {
  const load = (device: 'webgpu' | 'wasm'): Promise<any> =>
    SamModel.from_pretrained(SEGMENT_MODEL.id, {
      dtype: 'fp32',
      device: { vision_encoder: device, prompt_encoder_mask_decoder: 'wasm' }
    })
  if (!('gpu' in navigator)) return load('wasm')
  return load('webgpu').catch(() => load('wasm'))
}

function start(): Promise<{ model: any; processor: any }> {
  engine ??= Promise.all([loadModel(), AutoProcessor.from_pretrained(SEGMENT_MODEL.id)]).then(([model, processor]) => ({
    model,
    processor
  }))
  engine.catch(() => (engine = null))
  return engine
}

async function handle(m: SegmentRequest): Promise<void> {
  const { model, processor } = await start()
  if (m.type === 'photo') {
    encoded = null
    const inputs = await processor(new RawImage(m.pixels, m.width, m.height, 4).rgb())
    encoded = {
      embeddings: await model.get_image_embeddings(inputs),
      original: inputs.original_sizes,
      reshaped: inputs.reshaped_input_sizes
    }
    post({ type: 'photo-ready' })
    return
  }
  if (!encoded) throw new Error('No photo')
  const [height, width] = encoded.original[0]
  const [rh, rw] = encoded.reshaped[0]
  const points = m.clicks.flatMap((c) => [(c.x / width) * rw, (c.y / height) * rh])
  const labels = m.clicks.map((c) => (c.add ? 1n : 0n))
  const outputs = await model({
    ...encoded.embeddings,
    input_points: new Tensor('float32', points, [1, 1, labels.length, 2]),
    input_labels: new Tensor('int64', labels, [1, 1, labels.length])
  })
  const [full] = await processor.post_process_masks(outputs.pred_masks, encoded.original, encoded.reshaped)
  const area = width * height
  const masks = [0, 1, 2].map((i) => new Uint8Array(full.data.slice(i * area, (i + 1) * area)))
  post({ type: 'guesses', id: m.id, masks, scores: Array.from(outputs.iou_scores.data as Float32Array) })
}

function post(m: SegmentReply): void {
  self.postMessage(m, { transfer: m.type === 'guesses' ? m.masks.map((x) => x.buffer) : [] })
}

// One at a time, in order: clicks sent while a photo is being read must wait.
let queue = Promise.resolve()
self.onmessage = (e: MessageEvent<SegmentRequest>) => {
  const m = e.data
  queue = queue
    .then(() => handle(m))
    .catch((err) => {
      console.error(err)
      post({ type: 'error', id: m.type === 'clicks' ? m.id : null, message: String(err) })
    })
}
