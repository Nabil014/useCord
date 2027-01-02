// The buttons of a call: under it, and the few that matter in the sidebar while you look at something else.
import { useId, type ComponentProps, type ReactNode } from 'react'
import { useState } from 'react'
import { useDismiss } from '../../lib/useDismiss.ts'
import { Button } from '../../ui/Button.tsx'
import { cn } from '../../ui/cn.ts'
import { Check, Select } from '../../ui/Field.tsx'
import { Icon, type IconName } from '../../ui/Icon.tsx'
import { named } from '../../ui/named.ts'
import type { Devices } from './useDevices.ts'
import { isPreset, SCREEN } from './screenQuality.ts'
import type { Camera } from './useCamera.ts'
import { keyName, type Microphone } from './useMicrophone.ts'
import type { ScreenShare } from './useScreenShare.ts'

/** Where they are drawn: under the call, in the bar of a phone, or in the sidebar. */
export type Place = 'call' | 'bar' | 'side'
const SHAPE = {
  call: 'h-15 min-w-20 content-center gap-1 rounded-xl px-2 hover:bg-raised max-md:h-12 max-md:w-11 max-md:min-w-0 max-md:px-0',
  bar: 'h-11 w-12 rounded-lg bg-high',
  side: 'size-9 rounded-md hover:bg-high pointer-coarse:size-11',
}
const SIZE = { call: 22, bar: 22, side: 18 }

/** One button of the call. `text` goes under the drawing where there is room. `tone` says it at a glance: something of yours is on, or is off. */
export function CallButton({ place, icon, label, text, tone, className, ...props }: ComponentProps<'button'> & { place: Place; icon: IconName; label: string; text?: string; tone?: 'on' | 'off' | 'danger' | undefined }) {
  return (
    <button data-slot="button" type="button" {...named(label)} {...props} className={cn('grid shrink-0 place-items-center text-ink transition-colors', SHAPE[place],
      tone === 'on' && 'text-live', tone === 'off' && 'text-bad', tone === 'danger' && 'bg-red text-white hover:bg-red/85', className)}>
      <Icon name={icon} size={SIZE[place]} />{place === 'call' && text && <span className="text-xs leading-none font-medium whitespace-nowrap max-md:hidden">{text}</span>}
    </button>
  )
}

/** A button with its options beside it. Choosing one closes them if it calls `close`. */
function Split({ label, disabled, button, children }: { label: string; disabled?: boolean; button: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false), id = useId()
  const box = useDismiss<HTMLSpanElement>(open, () => setOpen(false))
  const close = () => { box.current?.querySelector<HTMLButtonElement>('.more')?.focus(); setOpen(false) }
  return (
    // On a phone the options open over the whole row, where they fit.
    <span className="flex min-w-0 rounded-xl md:relative md:mr-1.5" ref={box}>
      <span className="contents" onClick={() => setOpen(false)}>{button}</span>
      <CallButton place="call" icon="down" label={label} className="more w-7 min-w-0 px-0 text-dim max-md:w-8 md:-ml-2.5 pointer-coarse:w-11" aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} onClick={() => setOpen(!open)} />
      {open && <span id={id} role="group" aria-label={label} className="options absolute bottom-[calc(100%+8px)] left-1/2 z-5 grid w-72 max-w-full -translate-x-1/2 gap-3 rounded-xl border border-line bg-rail p-3.5 text-left shadow-pop md:max-w-none">{children(close)}</span>}
    </span>
  )
}

const option = 'flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-md px-3 text-left text-sm font-semibold whitespace-nowrap hover:bg-raised aria-pressed:text-live pointer-coarse:min-h-11'
const LABELS = { audioinput: 'Micrófono', audiooutput: 'Altavoz', videoinput: 'Cámara' } as const

function Device({ devices, kind }: { devices: Devices; kind: keyof typeof LABELS }) {
  const list = devices.list.filter((d) => d.kind === kind && d.deviceId), label = LABELS[kind]
  if (!list.length) return <p className="text-sm text-dim">{label}: {kind === 'audiooutput' ? 'este navegador usa el del sistema.' : 'sin permiso o sin dispositivo.'}</p>
  return <Select label={label} className="h-10 text-sm pointer-coarse:h-11" value={list.some((d) => d.deviceId === devices.active(kind)) ? devices.active(kind) : list[0]!.deviceId} onChange={(e) => devices.choose(kind, e.target.value)}>
    {list.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
  </Select>
}

function MicButton({ mic, busy, place }: { mic: Microphone; busy: boolean; place: Place }) {
  const { open, deaf, ptt, talk } = mic
  return ptt.enabled
    ? <CallButton place={place} icon={open ? 'mic' : 'micOff'} tone={open ? 'on' : 'off'} label={`Mantén para hablar (${keyName(ptt.key)})`} text="Hablar" aria-pressed={open} disabled={deaf}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); talk(true) }} onPointerUp={() => talk(false)} onPointerCancel={() => talk(false)} />
    : <CallButton place={place} icon={open ? 'mic' : 'micOff'} tone={open ? undefined : 'off'} label={open ? 'Silenciar' : 'Activar micro'} text={open ? 'Silenciar' : 'Activar micro'} disabled={busy || !mic.ready} onClick={mic.toggle} />
}

/** Which microphone and speaker, not hearing anyone for a while, and talking only while holding a key. */
function AudioOptions({ mic, busy, devices }: { mic: Microphone; busy: boolean; devices: Devices }) {
  const [waiting, setWaiting] = useState(false), { ptt, changePtt } = mic
  return <>
    <Device devices={devices} kind="audioinput" /><Device devices={devices} kind="audiooutput" />
    <span className="grid">
      <Check checked={mic.deaf} disabled={busy} onChange={mic.toggleDeaf}>No oír a nadie</Check>
      <Check checked={ptt.enabled} onChange={(e) => changePtt({ ...ptt, enabled: e.target.checked })}>Pulsar para hablar</Check>
    </span>
    {ptt.enabled && <>
      <Button size="sm" className="justify-self-start" onClick={() => setWaiting(true)} onKeyDown={(e) => {
        if (!waiting) return
        e.preventDefault(); e.stopPropagation()
        if (e.code !== 'Escape' && e.code !== 'Tab') changePtt({ ...ptt, key: e.code })
        setWaiting(false)
      }}>{waiting ? 'Pulsa la tecla…' : `Tecla: ${keyName(ptt.key)} (cambiar)`}</Button>
      <small className="text-sm text-dim">Funciona con esta pestaña activa. También puedes mantener pulsado el botón del micrófono.</small>
    </>}
  </>
}

/** The microphone, the camera and the screen. Under the call each has its options beside it; in the sidebar, only what is on can be turned off. */
export function MediaButtons({ mic, camera, screen, busy, place, devices, perPage, onPerPage }: {
  mic: Microphone; camera: Camera; screen: ScreenShare; busy: boolean; place: Place; devices: Devices; perPage: number; onPerPage: (n: number) => void
}) {
  const cam = <CallButton place={place} icon="cam" tone={camera.on ? 'on' : undefined} label={camera.on ? 'Apagar cámara' : 'Encender cámara'} text="Cámara" disabled={busy} onClick={camera.toggle} />
  const share = <CallButton place={place} icon="screen" tone={screen.sharing ? 'on' : undefined} label={screen.sharing ? 'Dejar de compartir' : 'Compartir pantalla'} text="Compartir" disabled={busy} onClick={screen.toggle} />
  const talk = <MicButton mic={mic} busy={busy} place={place} />
  if (place !== 'call') return <>{talk}{camera.on && cam}{screen.sharing && share}</>
  return <>
    <Split label="Opciones de audio" button={talk}>{() => <AudioOptions mic={mic} busy={busy} devices={devices} />}</Split>
    <Split label="Opciones de cámara" disabled={busy} button={cam}>{(close) => <>
      <Device devices={devices} kind="videoinput" />
      {camera.blurs && <Check checked={!!camera.blur} onChange={camera.toggleBlur}>Desenfocar fondo</Check>}
      <Button size="sm" onClick={() => { close(); camera.preview() }}>Vista previa de la cámara</Button>
      <Select label="Cámaras a la vez" className="h-10 text-sm pointer-coarse:h-11" value={perPage} onChange={(e) => onPerPage(Number(e.target.value))}>{[4, 9, 16, 25].map((n) => <option key={n}>{n}</option>)}</Select>
    </>}</Split>
    <Split label="Resolución de la pantalla compartida" disabled={busy || screen.sharing} button={share}>{(close) => <span className="-m-1.5 grid gap-0.5">{Object.entries(SCREEN).map(([id, q]) => (
      <button data-slot="button" type="button" className={option} key={id} value={id} title={q.label} aria-pressed={screen.preset === id} onClick={() => { if (!isPreset(id)) return; close(); screen.choose(id) }}>
        {q.height}p · {q.fps} fps {screen.preset === id && <span aria-hidden="true" className="ml-auto">✓</span>}
      </button>
    ))}</span>}</Split>
  </>
}
