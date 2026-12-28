// Blurs what is behind you, in your own browser. The engine and its model come from our server, not from a CDN.
const lib = () => import('@livekit/track-processors') // Only downloaded by whoever opens a call.

export const canBlur = () => lib().then((m) => m.supportsBackgroundProcessors(), () => false)

export const blurProcessor = async () => (await lib()).BackgroundProcessor({
  mode: 'background-blur',
  blurRadius: 12,
  assetPaths: { tasksVisionFileSet: '/mediapipe/wasm', modelAssetPath: '/mediapipe/selfie_segmenter.tflite' },
})
