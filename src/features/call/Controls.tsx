// The buttons of a call. They are drawn twice: under the call, and in the sidebar while you look at something else.
import { useState, type ComponentProps, type ReactNode } from 'react'
import { useDismiss } from '../../lib/useDismiss.ts'
import { cn } from '../../ui/cn.ts'
import { Icon, type IconName } from '../../ui/Icon.tsx'
import { named } from '../../ui/named.ts'
import { isPreset, SCREEN } from './screenQuality.ts'
import type { Camera } from './useCamera.ts'
import { keyName, type Microphone } from './useMicrophone.ts'
import type { ScreenShare } from './useScreenShare.ts'

/** Where they are drawn: under the call, in the bar of a phone, in the sidebar's panel, or beside your name. */
export type Place = 'call' | 'bar' | 'side' | 'you'
const SHAPE = {
  call: 'h-12 w-14 rounded-xl bg-raised hover:bg-high max-md:w-11',
  bar: 'h-11 w-12 rounded-lg bg-high',
  side: 'h-9 w-full min-w-0 flex-1 rounded-md bg-high hover:bg-high/75 pointer-coarse:h-11',
  you: 'size-8 rounded-md text-dim hover:bg-high hover:text-ink pointer-coarse:size-11',
}
const SIZE = { call: 22, bar: 22, side: 19, you: 18 }

/** One button of the call. `tone` says it at a glance: something of yours is on, or is off. */
export function CallButton({ place, icon, label, tone, className, ...props }: ComponentProps<'button'> & { place: Place; icon: IconName; label: string; tone?: 'on' | 'off' | 'danger' | undefined }) {
  return (
    <button data-slot="button" type="button" {...named(label)} {...props} className={cn('grid shrink-0 place-items-center text-ink transition-colors', SHAPE[place],
      tone === 'on' && (place === 'you' ? 'text-live' : 'bg-ink text-stage hover:bg-ink/85'), tone === 'off' && 'bg-red/25 text-bad hover:bg-red/35 hover:text-bad',
      tone === 'danger' && 'bg-red text-white hover:bg-red/85', className)}>
      <Icon name={icon} size={SIZE[place]} />
    </button>
  )
}

/** The microphone and the sound: in the call's own controls and beside your name. */
export function VoiceButtons({ mic, busy, place }: { mic: Microphone; busy: boolean; place: Place }) {
  const { open, deaf, ptt, talk } = mic
  return <>
    {ptt.enabled
      ? <CallButton place={place} icon={open ? 'mic' : 'micOff'} tone={open ? 'on' : 'off'} label={`Mantén para hablar (${keyName(ptt.key)})`} aria-pressed={open} disabled={deaf}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); talk(true) }} onPointerUp={() => talk(false)} onPointerCancel={() => talk(false)} />
      : <CallButton place={place} icon={open ? 'mic' : 'micOff'} tone={open ? undefined : 'off'} label={open ? 'Silenciar' : 'Activar micro'} disabled={busy || !mic.ready} onClick={mic.toggle} />}
    <CallButton place={place} icon={deaf ? 'deaf' : 'headphones'} tone={deaf ? 'off' : undefined} label={deaf ? 'Dejar de ensordecer' : 'Ensordecer'} disabled={busy} onClick={mic.toggleDeaf} />
  </>
}

const option = 'flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-md px-3 text-left text-sm font-semibold whitespace-nowrap hover:bg-raised aria-pressed:text-live pointer-coarse:min-h-11'

/** The camera and the screen, each with its options beside it. */
export function MediaButtons({ camera, screen, busy, place }: { camera: Camera; screen: ScreenShare; busy: boolean; place: Place }) {
  const [menu, setMenu] = useState<'cam' | 'share' | null>(null)
  const close = () => setMenu(null)
  const box = useDismiss<HTMLSpanElement>(!!menu, close)
  const split = (kind: 'cam' | 'share', label: string, button: ReactNode, options: ReactNode) => (
    // In the sidebar and on a phone the options open over the whole row, where they fit.
    <span className={cn(kind, 'flex min-w-0', place === 'call' && 'md:relative')} ref={menu === kind ? box : undefined}>
      {button}
      <CallButton place={place} icon="down" label={label} className={cn('more rounded-l-none border-l border-stage', place === 'side' ? 'w-8 flex-none pointer-coarse:w-11' : 'w-7 max-md:w-8 pointer-coarse:w-11')} aria-expanded={menu === kind}
        disabled={busy || (kind === 'share' && screen.sharing)} onClick={() => setMenu(menu === kind ? null : kind)} />
      {menu === kind && <span className="menu absolute bottom-[calc(100%+8px)] left-1/2 z-5 grid w-max -translate-x-1/2 gap-0.5 rounded-xl border border-line bg-rail p-1.5 shadow-pop">{options}</span>}
    </span>
  )
  return <>
    {split('cam', 'Opciones de cámara',
      <CallButton place={place} icon="cam" tone={camera.on ? 'on' : undefined} className="rounded-r-none" label={camera.on ? 'Apagar cámara' : 'Encender cámara'} disabled={busy}
        onClick={() => { close(); camera.toggle() }} />,
      <>
        <button data-slot="button" type="button" className={option} onClick={() => { close(); camera.preview() }}>Vista previa de la cámara</button>
        {camera.blurs && <label className={option}><input data-slot="input" type="checkbox" className="size-4 accent-live" checked={!!camera.blur} onChange={camera.toggleBlur} />Desenfocar fondo</label>}
      </>)}
    {split('share', 'Resolución de la pantalla compartida',
      <CallButton place={place} icon="screen" tone={screen.sharing ? 'on' : undefined} className="rounded-r-none" label={screen.sharing ? 'Dejar de compartir' : 'Compartir pantalla'} disabled={busy}
        onClick={() => { close(); screen.toggle() }} />,
      Object.entries(SCREEN).map(([id, q]) => (
        <button data-slot="button" type="button" className={option} key={id} value={id} title={q.label} aria-pressed={screen.preset === id} onClick={() => {
          if (!isPreset(id)) return
          box.current?.querySelector<HTMLButtonElement>('.more')?.focus()
          close()
          screen.choose(id)
        }}>
          {q.height}p · {q.fps} fps {screen.preset === id && <span aria-hidden="true" className="ml-auto">✓</span>}
        </button>
      )))}
  </>
}
