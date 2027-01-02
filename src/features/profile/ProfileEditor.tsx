// Your profile card as others will see it, beside everything that changes how it looks.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AVAILABILITY, FRAMES, LETTERINGS, MAX_BANNER_MB, type Frame, type Lettering, type Member } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { fromCanvas, moves, sendImage } from '../../lib/images.ts'
import { personColor } from '../../lib/people.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Button, IconButton } from '../../ui/Button.tsx'
import { CropPhoto, usePhotoCrop } from '../../ui/CropPhoto.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Icon } from '../../ui/Icon.tsx'
import { Moving } from '../../ui/Moving.tsx'
import { Option } from '../../ui/Option.tsx'
import { Hint, Result, type Message } from '../../ui/Text.tsx'
import { bannerOf, Identity, Ring, themeOf } from './Identity.tsx'
import { About } from './Profile.tsx'
import { SAMPLE_BANNERS } from './banners.ts'

const swatch = 'grid gap-1.5 text-sm font-semibold [&>input]:h-11 [&>input]:w-32.5 [&>input]:cursor-pointer [&>input]:rounded-lg [&>input]:border [&>input]:border-field [&>input]:bg-rail [&>input]:p-1'

type Look = Pick<Member, 'color' | 'accent' | 'lettering' | 'frame'>
type Draft = Partial<Look> & { banner?: string } // An empty banner removes it.

const keys = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as T[]
const any = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!
const pathOf = (file: string) => '/banners/' + file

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
  const [message, setMessage] = useState<Message | null>(null)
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
    <dialog ref={ref} data-slot="modal" aria-label="Personalizar perfil" onClose={onClose}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-surface p-0 text-ink open:grid wide:grid-cols-[minmax(0,1fr)_minmax(0,460px)] max-wide:content-start max-wide:overflow-y-auto"
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); leave() }}>
      {/* What the others see on one side, and what changes it on the other. */}
      <section className={'showcase grid content-start gap-8 pb-9 wide:min-h-0 wide:overflow-y-auto' + theme.className} style={theme.style} aria-label="Vista previa">
        <div className="whole grid gap-3.5">
          <Identity member={shown} banner={banner} online note={AVAILABILITY[me.availability]} />
          <About member={me} teams={teams} />
        </div>
        <div className="in-chat mx-[clamp(20px,4vw,48px)] flex flex-wrap gap-x-8 gap-y-6 rounded-2xl bg-surface p-6 max-wide:hidden">
          <div className="flex min-w-0 flex-[1_1_240px] flex-col justify-between gap-6">
            <h3 className="text-sm font-semibold text-dim">Al pulsar tu nombre en el chat</h3>
            <p className="flex gap-3.5"><Avatar id={me.id} name={me.name} /><span className="grid min-w-0"><strong className="font-semibold text-(--person-text) underline underline-offset-4">{me.name}</strong>Aquí tu nombre no cambia: solo la tarjeta.</span></p>
          </div>
          <div className={'grid min-w-0 flex-[0_1_340px] content-start gap-3.5 self-start overflow-hidden rounded-2xl pb-4.5 shadow-pop' + theme.className} style={theme.style}>
            <Identity member={shown} banner={banner} online note={AVAILABILITY[me.availability]} />
            <About member={me} teams={teams} />
          </div>
        </div>
      </section>
      <form className="grid wide:min-h-0 [grid-template-rows:auto_auto_auto_auto_1fr] content-start gap-6 px-7 pt-7 wide:overflow-y-auto wide:border-l wide:border-line max-wide:px-4.5 max-wide:pt-6" onSubmit={(e) => { e.preventDefault(); save() }}>
        <header className="flex items-center gap-2.5">
          <h2 className="flex-1 text-2xl font-bold">Tu perfil</h2>
          <Button size="sm" onClick={() => change({ ...sample(any(SAMPLE_BANNERS.filter((b) => pathOf(b.file) !== banner))), lettering: any(keys(LETTERINGS)), frame: any(keys(FRAMES)) })}><Icon name="shuffle" size={18} />Mezclar</Button>
          <IconButton icon="close" label="Cerrar" onClick={leave} />
        </header>
        <div role="group" aria-labelledby="look-banner" className="grid gap-3">
          <h3 id="look-banner" className="font-bold">Banner</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {SAMPLE_BANNERS.map((b) => (
              <Option key={b.file} className="sample p-1.25 pb-2 [&>:is(img,canvas)]:aspect-3/1 [&>:is(img,canvas)]:w-full [&>:is(img,canvas)]:rounded-sm [&>:is(img,canvas)]:object-cover" aria-pressed={pathOf(b.file) === banner} onClick={() => change(sample(b))}><Moving src={pathOf(b.file)} />{b.label}</Option>
            ))}
            <Option className="content-center border border-dashed border-field bg-transparent" disabled={busy} onClick={() => picker.current!.click()}><Icon name="upload" size={18} />Subir el tuyo</Option>
            <input type="file" hidden ref={picker} accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Banner de perfil"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = '' }} />
          </div>
          {banner && <div className="flex flex-wrap gap-2.5">
            <Button size="sm" disabled={busy} onClick={adjust}>Ajustar banner</Button>
            <Button size="sm" disabled={busy} onClick={() => change({ banner: '' })}>Quitar banner</Button>
          </div>}
        </div>
        <div role="group" aria-labelledby="look-name" className="grid gap-3">
          <h3 id="look-name" className="font-bold">Estilo del nombre</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {keys<Lettering>(LETTERINGS).map((id) => (
              <Option key={id} aria-label={LETTERINGS[id]} title={LETTERINGS[id]} aria-pressed={shown.lettering === id} onClick={() => change({ lettering: id })}>
                <span className={'lettered max-w-full truncate px-1 [--l1:var(--link)] [--name:21px] [grid-area:auto] ' + id}>{me.name}</span>
              </Option>
            ))}
          </div>
        </div>
        <div role="group" aria-labelledby="look-frame" className="grid gap-3">
          <h3 id="look-frame" className="font-bold">Marco de la foto</h3>
          <div className="grid grid-cols-4 gap-2.5">
            {keys<Frame>(FRAMES).map((id) => (
              <Option key={id} aria-pressed={shown.frame === id} onClick={() => change({ frame: id })}>
                <svg aria-hidden="true" width="40" height="40" viewBox="0 0 120 120" fill="none"><circle cx="60" cy="60" r="38" fill="var(--field)" /><Ring frame={id} stroke="currentColor" /></svg>{FRAMES[id]}
              </Option>
            ))}
          </div>
        </div>
        <div role="group" aria-labelledby="look-colors" className="grid gap-3">
          <h3 id="look-colors" className="font-bold">Colores</h3>
          <div className="flex flex-wrap gap-3.5">
            <label className={swatch}>Color principal<input data-slot="input" type="color" value={color} onChange={(e) => change({ color: e.target.value, accent })} /></label>
            <label className={swatch}>Color de acento<input data-slot="input" type="color" value={accent} onChange={(e) => change({ color, accent: e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {banner && <Button size="sm" disabled={busy} onClick={matching}>Usar los del banner</Button>}
            {shown.color && <Button size="sm" onClick={() => change({ color: null, accent: null })}>Quitar colores</Button>}
          </div>
        </div>
        <footer className="sticky bottom-0 z-1 -mx-7 flex items-center gap-2.5 self-end border-t border-line bg-surface px-7 py-4 max-wide:-mx-4.5 max-wide:px-4.5 max-wide:pb-[max(16px,env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1">{error || message ? <Result message={error ? { text: error, bad: true } : message} /> : dirty && <Hint>Cambios sin guardar</Hint>}</div>
          <Button look="ghost" className="px-3.5" disabled={!dirty || busy} onClick={() => { setDraft({}); setDirty(false); setMessage(null); setError('') }}>Descartar</Button>
          <Button type="submit" look="primary" disabled={!dirty || busy}>Guardar perfil</Button>
        </footer>
      </form>
      {photo && createPortal(
        <Dialog title="Ajustar banner de perfil" onClose={() => setPhoto(null)} onSave={async () => keep(await fromCanvas(canvas.current!))}>
          <CropPhoto image={photo} canvas={canvas} width={960} height={320} />
        </Dialog>, document.body)}
    </dialog>
  )
}
