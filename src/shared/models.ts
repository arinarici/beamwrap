/** The segmentation model, pinned to one revision so every install is identical. */
export const SEGMENT_MODEL = {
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
  ] as { path: string; size?: number; sha256?: string }[]
}
