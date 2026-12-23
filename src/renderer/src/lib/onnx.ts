import { env } from '@huggingface/transformers'
import mjsUrl from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url'
import wasmUrl from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url'

// Everything comes from this machine: the runtime from the app bundle, the
// models from the folder the app downloaded them to.
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = 'models://local/'
env.useBrowserCache = false
env.useWasmCache = false
env.backends.onnx.wasm!.wasmPaths = {
  mjs: new URL(mjsUrl, self.location.href).href,
  wasm: new URL(wasmUrl, self.location.href).href
}

/** Loads on the graphics chip, or on the processor where that is not possible. */
export async function onBestDevice<T>(load: (device: 'webgpu' | 'wasm') => Promise<T>): Promise<T> {
  if (!('gpu' in navigator)) return load('wasm')
  return load('webgpu').catch(() => load('wasm'))
}
