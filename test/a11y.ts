// What a person needs from any screen: named controls, readable text, reachable targets, no sideways scroll.
import type { Page } from 'playwright-core'

export async function problems(page: Page, { touch = false } = {}) {
  return page.evaluate((touch) => {
    const found: string[] = []
    const root: ParentNode = document.querySelector('dialog[open]') ?? document
    const show = (el: Element) => `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}"> ${(el.textContent ?? '').trim().slice(0, 30)}`
    const seen = (el: Element) => {
      const box = el.getBoundingClientRect(), style = getComputedStyle(el)
      if (!box.width || !box.height || style.visibility === 'hidden' || style.opacity === '0') return null
      if (box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) return null
      // Covered by a drawer or another layer: not on screen.
      const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, box.x + box.width / 2)), Math.min(innerHeight - 1, Math.max(0, box.y + box.height / 2)))
      return hit && (el === hit || el.contains(hit) || hit.contains(el)) ? box : null
    }
    if (document.documentElement.scrollWidth > innerWidth) found.push(`se sale por la derecha: ${document.documentElement.scrollWidth} > ${innerWidth}`)
    for (const el of root.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea')) {
      const box = seen(el)
      if (!box) continue
      const labelled = el as HTMLInputElement
      const name = el.getAttribute('aria-label') || el.textContent?.trim() || labelled.labels?.[0]?.textContent?.trim()
        || el.getAttribute('title') || el.getAttribute('placeholder') || el.querySelector('img[alt]')?.getAttribute('alt')
      if (!name) found.push('sin nombre accesible: ' + show(el))
      const inline = el.tagName === 'A' || (el as HTMLInputElement).type === 'checkbox' // Its label is the target.
      if (touch && !inline && (box.height < 40 || box.width < 40)) found.push(`pequeño para el dedo (${Math.round(box.width)}×${Math.round(box.height)}): ${show(el)}`)
    }
    // Contrast, WCAG AA.
    const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const light = ([r, g, b]: number[]) => [r!, g!, b!].map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i]!, 0)
    const background = (el: Element): number[] => {
      for (let at: Element | null = el; at; at = at.parentElement) {
        const [r, g, b, a = 1] = parse(getComputedStyle(at).backgroundColor)
        if (a >= 1) return [r!, g!, b!]
      }
      return parse(getComputedStyle(document.body).backgroundColor)
    }
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
      if (!own || el.closest('[aria-hidden=true], option, :disabled') || !seen(el)) continue
      const style = getComputedStyle(el)
      const [a, b] = [light(parse(style.color)), light(background(el))]
      const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
      const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700)
      if (ratio < (large ? 3 : 4.5)) found.push(`contraste ${ratio.toFixed(1)}: ${show(el)}`)
    }
    return [...new Set(found)]
  }, touch)
}
