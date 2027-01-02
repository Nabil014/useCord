// Choosing an image and the part of it that is kept.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MAX_ANIMATED_AVATAR_MB } from '../../shared/schema.ts'
import { moves } from '../lib/images.ts'
import { Button } from './Button.tsx'
import { cn } from './cn.ts'

/** What the canvas shows is what gets saved, at `width` × `height`. */
export function CropPhoto({ image, canvas, round = false, width = 256, height = 256 }: { round?: boolean; width?: number; height?: number; image: ImageBitmap; canvas: React.RefObject<HTMLCanvasElement | null> }) {
  const center = { x: image.width / 2, y: image.height / 2 }
  const [position, setPosition] = useState(center)
  const [zoom, setZoom] = useState(100)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  // The part of the image in view, as wide and tall as fits in it.
  const fit = Math.min(image.width, image.height * width / height)
  const viewWidth = fit * 100 / zoom, viewHeight = viewWidth * height / width
  const clamp = (n: number, size: number, view: number) => Math.max(view / 2, Math.min(size - view / 2, n))
  const move = (dx: number, dy: number) => setPosition(p => ({
    x: clamp(p.x - dx, image.width, viewWidth), y: clamp(p.y - dy, image.height, viewHeight),
  }))

  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(image, position.x - viewWidth / 2, position.y - viewHeight / 2, viewWidth, viewHeight, 0, 0, width, height)
  }, [canvas, image, position, viewWidth, viewHeight, width, height])

  return (
    <div className="grid min-w-0 justify-items-center gap-2 text-center">
      <canvas className={cn('h-auto w-[min(100%,256px,34dvh)] cursor-grab touch-none rounded-xl bg-rail ring-1 ring-field active:cursor-grabbing', round && 'rounded-full', width > height && 'w-full')} ref={canvas} width={width} height={height} tabIndex={0} aria-label="Recorte de la imagen" aria-describedby="crop-help"
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        }}
        onLostPointerCapture={() => { drag.current = null }}
        onPointerMove={e => {
          const last = drag.current
          if (!last || last.id !== e.pointerId) return
          const scale = viewWidth / e.currentTarget.getBoundingClientRect().width
          move((e.clientX - last.x) * scale, (e.clientY - last.y) * scale)
          last.x = e.clientX
          last.y = e.clientY
        }}
        onKeyDown={e => {
          const step = viewWidth / 50
          if (e.key === 'ArrowLeft') move(-step, 0)
          else if (e.key === 'ArrowRight') move(step, 0)
          else if (e.key === 'ArrowUp') move(0, -step)
          else if (e.key === 'ArrowDown') move(0, step)
          else return
          e.preventDefault()
        }} />
      <small id="crop-help">Arrastra la imagen o usa las flechas para moverla.</small>
      <label className="grid w-full text-sm font-semibold">Zoom · {zoom} %
        <input data-slot="input" type="range" className="h-11 w-full accent-link" min={100} max={400} value={zoom} aria-label="Zoom" aria-valuetext={zoom + ' %'}
          onChange={e => {
            const next = e.target.valueAsNumber
            const view = fit * 100 / next
            setPosition({ x: clamp(position.x, image.width, view), y: clamp(position.y, image.height, view * height / width) })
            setZoom(next)
          }} />
      </label>
      <Button size="sm" onClick={() => { setPosition(center); setZoom(100) }}>Restablecer recorte</Button>
    </div>
  )
}

export function usePhotoCrop(current: string, preserveAnimation = false) {
  const [animation, setAnimation] = useState<{ file: Blob; url: string } | null>(null)
  useEffect(() => () => { if (animation) URL.revokeObjectURL(animation.url) }, [animation])
  const [photo, setPhoto] = useState<ImageBitmap | null>()
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [version, setVersion] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => () => photo?.close(), [photo])
  const choose = async (file?: File) => {
    setReading(true)
    setError('')
    try {
      const source = file ?? await (await fetch(current)).blob()
      if (preserveAnimation && await moves(source)) {
        if (!file) return setError('La foto animada se muestra centrada y no se puede ajustar.')
        if (file.size > MAX_ANIMATED_AVATAR_MB * 1048576) return setError(`La foto animada admite hasta ${MAX_ANIMATED_AVATAR_MB} MB.`)
        const frame = await createImageBitmap(file)
        frame.close()
        setAnimation({ file, url: URL.createObjectURL(file) })
        return
      }
      setPhoto(await createImageBitmap(source))
      setVersion(v => v + 1)
    } catch { setError('No se pudo leer la imagen. Elige otra foto.') }
    finally { setReading(false) }
  }
  return { animation, setAnimation, photo, setPhoto, canvas, version, error, setError, reading, choose }
}
