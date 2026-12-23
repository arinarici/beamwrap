import { AutoModelForDepthEstimation, Tensor } from '@huggingface/transformers'
import { MODELS } from '../../../shared/models'
import { reliefFrom } from '../../../shared/relief'
import { onBestDevice } from './onnx'

export interface DepthRequest {
  id: number
  /** RGBA. Both sides must divide by PATCH. */
  pixels: Uint8ClampedArray
  /** 1 where the mask is. */
  inside: Uint8Array
  width: number
  height: number
}

export type DepthReply = { id: number; data: Float32Array } | { id: number; error: string }

/** Colors as the model was trained to see them. */
const MEAN = [0.485, 0.456, 0.406]
const SPREAD = [0.229, 0.224, 0.225]

/* eslint-disable @typescript-eslint/no-explicit-any -- transformers.js models are untyped */
let engine: Promise<any> | null = null

function start(): Promise<any> {
  engine ??= onBestDevice((device) =>
    AutoModelForDepthEstimation.from_pretrained(MODELS.depth.id, { dtype: 'fp16', device })
  )
  engine.catch(() => (engine = null))
  return engine
}

async function handle({ pixels, inside, width, height }: DepthRequest): Promise<Float32Array> {
  const model = await start()
  const area = width * height
  const colors = new Float32Array(3 * area)
  for (let c = 0; c < 3; c++)
    for (let i = 0; i < area; i++) colors[c * area + i] = (pixels[i * 4 + c] / 255 - MEAN[c]) / SPREAD[c]
  const { predicted_depth: near } = await model({ pixel_values: new Tensor('float32', colors, [1, 3, height, width]) })
  const [h, w] = near.dims.slice(-2)
  if (w !== width || h !== height) throw new Error(`Expected ${width} by ${height}, got ${w} by ${h}`)
  return reliefFrom(near.data as Float32Array, inside, width, height)
}

const post = (m: DepthReply): void => self.postMessage(m, { transfer: 'data' in m ? [m.data.buffer] : [] })

let queue = Promise.resolve()
self.onmessage = (e: MessageEvent<DepthRequest>) => {
  const { id } = e.data
  queue = queue
    .then(() => handle(e.data))
    .then((data) => post({ id, data }))
    .catch((err) => {
      console.error(err)
      post({ id, error: String(err) })
    })
}
