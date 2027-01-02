// An image that may be animated, and stays still for those who ask for less motion.
import { useEffect, useRef } from 'react'

/** Small images are pixel art: enlarged without blurring. */
const pixels = (width: number) => (width < 480 ? 'pixels' : '')

/** A decorative image that may be animated. */
export function Moving({ src, still, avatar = false }: { src: string; still?: boolean; avatar?: boolean }) {
  if (still || matchMedia('(prefers-reduced-motion: reduce)').matches) return <Still src={src} avatar={avatar} />
  if (avatar) return <img src={src} alt="" />
  return <img src={src} alt="" onLoad={(e) => { e.currentTarget.className = pixels(e.currentTarget.naturalWidth) }} />
}

/** The first frame only, for those who ask their system for less motion. */
function Still({ src, avatar }: { src: string; avatar: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const image = new Image()
    image.onload = () => {
      const canvas = ref.current
      if (!canvas) return
      if (avatar) {
        const w = image.naturalWidth, h = image.naturalHeight, side = Math.min(w, h)
        canvas.width = canvas.height = Math.min(256, side)
        canvas.getContext('2d')!.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, canvas.width, canvas.height)
        return
      }
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      canvas.className = pixels(image.naturalWidth)
      canvas.getContext('2d')!.drawImage(image, 0, 0)
    }
    image.src = src
    return () => { image.onload = null }
  }, [src, avatar])
  return <canvas ref={ref} />
}
