// The animation of a super reaction. It is drawn over the page, so the chat neither clips it nor grows with it.
const PIECES = 14
const AT_ONCE = 4
let playing = 0

/** Throws copies of the emoji out of `from`, if it is in view. Nothing moves for whoever asked their system for less motion. */
export function burst(from: Element, emoji: string) {
  const box = from.getBoundingClientRect()
  const view = from.closest('.messages')?.getBoundingClientRect()
  if (playing >= AT_ONCE || !box.width || (view && (box.bottom < view.top || box.top > view.bottom))) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const layer = document.createElement('div')
  layer.className = 'burst'
  layer.setAttribute('aria-hidden', 'true')
  const x = box.left + Math.min(box.width / 2, 24)
  const y = box.top + box.height / 2
  const throwOne = (size: number, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const piece = document.createElement('span')
    piece.textContent = emoji
    Object.assign(piece.style, { left: `${x}px`, top: `${y}px`, fontSize: `${size}px` })
    layer.append(piece)
    return piece.animate(frames, { fill: 'both', ...options }).finished
  }
  const at = (dx: number, dy: number, scale: number, turn = 0) => `translate(-50%, -50%) translate(${dx}px, ${dy}px) rotate(${turn}deg) scale(${scale})`
  document.body.append(layer)
  playing++
  const pieces = Array.from({ length: PIECES }, (_, i) => {
    // Spread like a fan that opens upwards, and then they fall.
    const angle = Math.PI * (.1 + .8 * (i + Math.random()) / PIECES)
    const reach = 70 + Math.random() * 90
    const [dx, dy, turn] = [Math.cos(angle) * reach, -Math.sin(angle) * reach, (Math.random() - .5) * 240]
    return throwOne(16 + Math.random() * 14, [
      { transform: at(0, 0, .2), opacity: 1, easing: 'cubic-bezier(.1, .7, .3, 1)' },
      { transform: at(dx, dy, 1, turn / 2), opacity: 1, offset: .45, easing: 'ease-in' },
      { transform: at(dx * 1.25, dy + 90, .7, turn), opacity: 0 },
    ], { duration: 1100 + Math.random() * 400, delay: Math.random() * 120 })
  })
  const big = throwOne(64, [
    { transform: at(0, 0, .2), opacity: 0, easing: 'cubic-bezier(.2, 1.6, .4, 1)' },
    { transform: at(0, -56, 1), opacity: 1, offset: .3 },
    { transform: at(0, -62, 1), opacity: 1, offset: .7, easing: 'ease-in' },
    { transform: at(0, -90, 1.3), opacity: 0 },
  ], { duration: 1300 })
  Promise.allSettled([big, ...pieces]).then(() => { layer.remove(); playing-- })
}
