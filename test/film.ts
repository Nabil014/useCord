// The moving content that is shared while measuring (PLAN-RUST.md), the same for the web app and the Rust spike.
import { chromium } from 'playwright-core'

export const FILM = `<title>PELICULA</title><style>body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas width=2560 height=1440></canvas><script>
    const c=document.querySelector('canvas').getContext('2d');let n=0;(function f(){n++;
    c.fillStyle='#123';c.fillRect(0,0,2560,1440);for(let i=0;i<8;i++){c.fillStyle='hsl('+i*45+' 70% 50%)';c.fillRect((n*9+i*330)%2560,i*180,300,150)}
    c.fillStyle='#fff';c.font='200px sans-serif';c.fillText(n,900,760);requestAnimationFrame(f)})()</script>`

/** Covers the real screen from a Chrome of its own, which is not measured. A new window opens on top of the rest. */
export async function fullScreenFilm() {
  const browser = await chromium.launch({ channel: 'chrome', headless: false })
  const page = await browser.newPage({ viewport: null })
  await page.setContent(FILM)
  await page.bringToFront()
  const devtools = await page.context().newCDPSession(page)
  const { windowId } = await devtools.send('Browser.getWindowForTarget')
  await devtools.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } })
  return () => browser.close()
}
