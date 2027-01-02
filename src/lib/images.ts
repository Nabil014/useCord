// Images on their way to the server.
import { animatedImage } from '../../shared/schema.ts'

export async function moves(file: Blob) {
  return animatedImage(new Uint8Array(await file.slice(0, 21).arrayBuffer()))
}

export async function sendImage(body: Blob, path: string) {
  const res = await fetch('/api' + path, { method: 'PUT', body })
  if (!res.ok) throw new Error((await res.json()).error)
}

/** What the crop shows. */
export const fromCanvas = (canvas: HTMLCanvasElement) => new Promise<Blob>((done, fail) => canvas.toBlob(
  blob => blob ? done(blob) : fail(new Error('No se pudo procesar la imagen.')), 'image/webp', .85))
