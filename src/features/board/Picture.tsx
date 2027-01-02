// A copy of a whiteboard, only to look at.
import { useEffect, useState } from 'react'
import { exportToSvg, restoreElements } from '@excalidraw/excalidraw'
import type { BoardElement } from '../../../shared/schema.ts'
import { Hint } from '../../ui/Text.tsx'
import { dataUrl } from './images.ts'

const restore = restoreElements as unknown as (elements: readonly BoardElement[], local: null) => readonly BoardElement[]
const draw = exportToSvg as unknown as (scene: { elements: readonly BoardElement[]; appState: object; files: object }) => Promise<SVGSVGElement>

export default function Picture({ channelId, elements }: { channelId: string; elements: BoardElement[] }) {
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false, url = ''
    ;(async () => {
      const ids = [...new Set(elements.flatMap((e) => (e.fileId ? [e.fileId] : [])))]
      const files = await Promise.all(ids.map(async (id) => {
        const res = await fetch(`/api/channels/${channelId}/board/images/${id}`).catch(() => null)
        if (!res?.ok) return [] // That image is gone: the rest still shows.
        const blob = await res.blob()
        return [[id, { id, mimeType: blob.type, dataURL: await dataUrl(blob), created: 0 }]] as const
      }))
      const svg = await draw({ elements: restore(elements, null), appState: { exportBackground: true, viewBackgroundColor: '#ffffff' }, files: Object.fromEntries(files.flat()) })
      if (gone) return
      // As an image nothing inside it can run.
      url = URL.createObjectURL(new Blob([svg.outerHTML], { type: 'image/svg+xml' }))
      setSrc(url)
    })().catch(() => { if (!gone) setFailed(true) })
    return () => { gone = true; URL.revokeObjectURL(url) }
  }, [])
  return failed ? <Hint>No se pudo dibujar la pizarra.</Hint> : src ? <a href={src} target="_blank" rel="noreferrer" title="Ver en grande"><img src={src} alt="Pizarra de la reunión" className="max-h-80 w-full rounded-lg border border-line bg-white object-contain" /></a> : <Hint role="status">Cargando la pizarra…</Hint>
}
