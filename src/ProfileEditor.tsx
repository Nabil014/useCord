// Your profile card as others will see it, beside everything that changes how it looks.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AVAILABILITY, FRAMES, LETTERINGS, MAX_BANNER_MB } from '../shared/schema.ts'
import type { Frame, Lettering, Member } from '../shared/schema.ts'
import { CropPhoto, fromCanvas, sendImage, usePhotoCrop } from './Account.tsx'
import { Dialog } from './Admin.tsx'
import { api, messageOf } from './api.ts'
import { SAMPLE_BANNERS } from './banners.ts'
import { Icon } from './Icon.tsx'
import { Avatar, bannerOf, Identity, Moving, personColor, Ring, themeOf } from './Person.tsx'
import { About } from './Profile.tsx'

type Look = Pick<Member, 'color' | 'accent' | 'lettering' | 'frame'>
type Draft = Partial<Look> & { banner?: string } // An empty banner removes it.

const keys = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as T[]
const any = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!
const pathOf = (file: string) => '/banners/' + file

/** A GIF, or a WebP whose header says it moves. */
async function moves(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 21).arrayBuffer())
  const text = String.fromCharCode(...head)
  return text.startsWith('GIF8') || (text.startsWith('RIFF') && text.slice(8, 16) === 'WEBPVP8X' && !!(head[20]! & 2))
}

/** The two colors that stand out in an image: its strongest hue, and the strongest one that is clearly another. */
async function colorsOf(src: string): Promise<{ color: string; accent: string }> {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 60; canvas.height = 20
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(image, 0, 0, 60, 20)
  const { data } = ctx.getImageData(0, 0, 60, 20)
  const hues = Array.from({ length: 12 }, () => ({ weight: 0, sum: [0, 0, 0] }))
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i]!, data[i + 1]!, data[i + 2]!] as const, [r, g, b] = rgb
    const top = Math.max(...rgb), range = top - Math.min(...rgb)
    const hue = !range ? 0 : top === r ? ((g - b) / range + 6) % 6 : top === g ? (b - r) / range + 2 : (r - g) / range + 4
    const weight = 1 + range * top / 255, bin = hues[Math.floor(hue * 2) % 12]!
    bin.weight += weight
    rgb.forEach((v, n) => { bin.sum[n]! += v * weight })
  }
  const strongest = (among: number[]) => among.reduce((a, b) => (hues[b]!.weight > hues[a]!.weight ? b : a))
  const hex = (i: number) => '#' + hues[i]!.sum.map((v) => Math.round(v / hues[i]!.weight).toString(16).padStart(2, '0')).join('')
  const first = strongest([...hues.keys()])
  const second = strongest([...hues.keys()].filter((i) => { const d = Math.abs(i - first); return Math.min(d, 12 - d) > 1 }))
  return { color: hex(first), accent: hex(hues[second]!.weight > hues[first]!.weight / 10 ? second : first) }
}

export function ProfileEditor({ me, teams, onClose }: { me: Member; teams: string[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const [draft, setDraft] = useState<Draft>({})
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  /** The banner the server already has, so saving again doesn't send it again. */
  const sent = useRef<string | undefined>(undefined)
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), [])

  const banner = draft.banner ?? bannerOf(me)
  const { photo, setPhoto, canvas, error, setError, choose } = usePhotoCrop(banner)
  const shown: Member = { ...me, ...draft, banner: me.banner }
  const own = personColor(me.id)
  const color = shown.color ?? own, accent = shown.accent ?? shown.color ?? own
  const theme = themeOf(shown)

  const change = (next: Draft) => { setDraft((d) => ({ ...d, ...next })); setDirty(true); setMessage(null); setError('') }
  const keep = (image: Blob) => {
    const url = URL.createObjectURL(image)
    urls.current.push(url)
    change({ banner: url })
  }
  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true); setMessage(null); setError('')
    try { await work() } catch (e) { setMessage({ text: messageOf(e), bad: true }) }
    setBusy(false)
  }
  /** One that moves is kept whole: cropping would leave a single frame. */
  const pick = (file: File) => attempt(async () => {
    if (!await moves(file)) return choose(file)
    if (file.size > MAX_BANNER_MB * 1048576) throw new Error(`El banner animado admite hasta ${MAX_BANNER_MB} MB.`)
    await createImageBitmap(file).then((frame) => frame.close(), () => { throw new Error('No se pudo leer la imagen. Elige otra.') })
    keep(file)
  })
  const adjust = () => attempt(async () => {
    if (await moves(await (await fetch(banner)).blob())) throw new Error('Un banner animado se muestra centrado y no se puede ajustar.')
    await choose()
  })
  const sample = ({ file, color, accent }: (typeof SAMPLE_BANNERS)[number]): Draft => ({ banner: pathOf(file), color, accent })
  const matching = () => attempt(async () => {
    const known = SAMPLE_BANNERS.find((b) => pathOf(b.file) === banner)
    change(known ? { color: known.color, accent: known.accent } : await colorsOf(banner))
  })
  const save = () => attempt(async () => {
    if (draft.banner !== undefined && draft.banner !== sent.current) {
      if (draft.banner) {
        const res = await fetch(draft.banner)
        if (!res.ok) throw new Error('No se pudo cargar el banner.')
        await sendImage(await res.blob(), '/me/banner')
      } else await api('/me/banner', { method: 'DELETE' })
      sent.current = draft.banner
    }
    if ('color' in draft || 'accent' in draft) await (shown.color ? api('/me/colors', { method: 'PUT', body: { color, accent } }) : api('/me/colors', { method: 'DELETE' }))
    if (draft.lettering || draft.frame) await api('/me/look', { method: 'PUT', body: { lettering: shown.lettering, frame: shown.frame } })
    setDirty(false)
    setMessage({ text: 'Perfil guardado.' })
  })
  const leave = () => { if (!dirty || confirm('¿Salir sin guardar los cambios?')) onClose() }

  return (
    <dialog ref={ref} className="editor" aria-label="Personalizar perfil" onClose={onClose}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); leave() }}>
      <section className={'showcase' + theme.className} style={theme.style} aria-label="Vista previa">
        <div className="whole">
          <Identity member={shown} banner={banner} online note={AVAILABILITY[me.availability]} />
          <About member={me} teams={teams} />
        </div>
        <div className="in-chat">
          <div>
            <h3>Al pulsar tu nombre en el chat</h3>
            <p><Avatar id={me.id} name={me.name} /><span><strong>{me.name}</strong>Aquí tu nombre no cambia: solo la tarjeta.</span></p>
          </div>
          <div className={'person-card' + theme.className} style={theme.style}>
            <Identity member={shown} banner={banner} online note={AVAILABILITY[me.availability]} />
            <About member={me} teams={teams} />
          </div>
        </div>
      </section>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <header>
          <h2>Tu perfil</h2>
          <button type="button" onClick={() => change({ ...sample(any(SAMPLE_BANNERS.filter((b) => pathOf(b.file) !== banner))), lettering: any(keys(LETTERINGS)), frame: any(keys(FRAMES)) })}><Icon name="shuffle" size={18} />Mezclar</button>
          <button type="button" className="icon" aria-label="Cerrar" title="Cerrar" onClick={leave}><Icon name="close" /></button>
        </header>
        <div role="group" aria-labelledby="look-banner">
          <h3 id="look-banner">Banner</h3>
          <div className="options">
            {SAMPLE_BANNERS.map((b) => (
              <button key={b.file} type="button" className="sample" aria-pressed={pathOf(b.file) === banner} onClick={() => change(sample(b))}><Moving src={pathOf(b.file)} />{b.label}</button>
            ))}
            <button type="button" className="upload" disabled={busy} onClick={() => picker.current!.click()}><Icon name="upload" size={18} />Subir el tuyo</button>
            <input type="file" hidden ref={picker} accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Banner de perfil"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = '' }} />
          </div>
          {banner && <div className="row">
            <button type="button" disabled={busy} onClick={adjust}>Ajustar banner</button>
            <button type="button" disabled={busy} onClick={() => change({ banner: '' })}>Quitar banner</button>
          </div>}
        </div>
        <div role="group" aria-labelledby="look-name">
          <h3 id="look-name">Estilo del nombre</h3>
          <div className="options">
            {keys<Lettering>(LETTERINGS).map((id) => (
              <button key={id} type="button" aria-label={LETTERINGS[id]} title={LETTERINGS[id]} aria-pressed={shown.lettering === id} onClick={() => change({ lettering: id })}>
                <span className={'lettered ' + id}>{me.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div role="group" aria-labelledby="look-frame">
          <h3 id="look-frame">Marco de la foto</h3>
          <div className="options four">
            {keys<Frame>(FRAMES).map((id) => (
              <button key={id} type="button" aria-pressed={shown.frame === id} onClick={() => change({ frame: id })}>
                <svg aria-hidden="true" width="40" height="40" viewBox="0 0 120 120" fill="none"><circle cx="60" cy="60" r="38" fill="var(--field)" /><Ring frame={id} stroke="currentColor" /></svg>{FRAMES[id]}
              </button>
            ))}
          </div>
        </div>
        <div role="group" aria-labelledby="look-colors">
          <h3 id="look-colors">Colores</h3>
          <div className="colors">
            <label>Color principal<input type="color" value={color} onChange={(e) => change({ color: e.target.value, accent })} /></label>
            <label>Color de acento<input type="color" value={accent} onChange={(e) => change({ color, accent: e.target.value })} /></label>
          </div>
          <div className="row">
            {banner && <button type="button" disabled={busy} onClick={matching}>Usar los del banner</button>}
            {shown.color && <button type="button" onClick={() => change({ color: null, accent: null })}>Quitar colores</button>}
          </div>
        </div>
        <footer>
          {error ? <p className="error" role="alert">{error}</p>
            : message ? <p className={message.bad ? 'error' : 'ok'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>
            : <p className="hint">{dirty && 'Cambios sin guardar'}</p>}
          <button type="button" disabled={!dirty || busy} onClick={() => { setDraft({}); setDirty(false); setMessage(null); setError('') }}>Descartar</button>
          <button className="primary" disabled={!dirty || busy}>Guardar perfil</button>
        </footer>
      </form>
      {photo && createPortal(
        <Dialog title="Ajustar banner de perfil" onClose={() => setPhoto(null)} onSave={async () => keep(await fromCanvas(canvas.current!))}>
          <CropPhoto image={photo} canvas={canvas} width={960} height={320} />
        </Dialog>, document.body)}
    </dialog>
  )
}
