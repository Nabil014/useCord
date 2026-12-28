// Blurs what is behind you, in your own browser. The engine and its model come from our server, not from a CDN.
const lib = () => import('@livekit/track-processors') // Only downloaded by whoever opens a call.

export const canBlur = () => lib().then((m) => m.supportsBackgroundProcessors(), () => false)

/** How much to blur; 0 is not at all. */
export const BLUR = { none: 0, soft: 5, strong: 12 }

export const blurProcessor = async (blurRadius: number) => (await lib()).BackgroundProcessor({
  mode: 'background-blur',
  blurRadius,
  assetPaths: { tasksVisionFileSet: '/mediapipe/wasm', modelAssetPath: '/mediapipe/selfie_segmenter.tflite' },
})
