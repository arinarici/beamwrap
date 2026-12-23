interface Model {
  /** On Hugging Face, and the folder it is kept in. */
  id: string
  /** Pinned, so every install is identical. */
  revision: string
  files: { path: string; size?: number; sha256?: string }[]
}

/** SlimSAM finds the object that was clicked. */
const segment: Model = {
  id: 'Xenova/slimsam-77-uniform',
  revision: '5850ab45f587c112167512ffef949107115e26a0',
  files: [
    { path: 'config.json' },
    { path: 'preprocessor_config.json' },
    {
      path: 'onnx/vision_encoder.onnx',
      size: 23276014,
      sha256: '9f8433273a6750b587779baa0cf5508111001bf7e7acfcf585d370139fd366d0'
    },
    {
      path: 'onnx/prompt_encoder_mask_decoder.onnx',
      size: 16557892,
      sha256: 'f4514391764fbd56e08e119060d874ecd7d52994bfb1968af159e12d4943b5bb'
    }
  ]
}

/** Depth Anything V2 Small tells near from far. The larger ones may not be used commercially. */
const depth: Model = {
  id: 'onnx-community/depth-anything-v2-small',
  revision: '4472b7362082ad9968fee890ca0f1e5aca36b93d',
  files: [
    { path: 'config.json' },
    {
      path: 'onnx/model_fp16.onnx',
      size: 49642442,
      sha256: '2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04'
    }
  ]
}

export const MODELS = { segment, depth }
export type ModelName = keyof typeof MODELS
/** In the order they are needed. */
export const MODEL_NAMES: ModelName[] = ['segment', 'depth']
