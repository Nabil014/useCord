// The buttons of a call. They are drawn twice: under the call, and in the sidebar while you look at something else.
import { useState, type ReactNode } from 'react'
import { useDismiss } from '../../lib/useDismiss.ts'
import { Icon } from '../../ui/Icon.tsx'
import { named } from '../../ui/named.ts'
import { isPreset, SCREEN } from './screenQuality.ts'
import type { Camera } from './useCamera.ts'
import { keyName, type Microphone } from './useMicrophone.ts'
import type { ScreenShare } from './useScreenShare.ts'

/** The microphone and the sound: in the call's own controls and beside your name. */
export function VoiceButtons({ mic, busy, kind = '', size = 23 }: { mic: Microphone; busy: boolean; kind?: string; size?: number }) {
  const { open, deaf, ptt, talk } = mic
  return <>
    {ptt.enabled
      ? <button className={kind + (open ? 'on' : 'off')} {...named(`Mantén para hablar (${keyName(ptt.key)})`)} aria-pressed={open} disabled={deaf}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); talk(true) }} onPointerUp={() => talk(false)} onPointerCancel={() => talk(false)}>
        <Icon name={open ? 'mic' : 'micOff'} size={size} />
      </button>
      : <button className={kind + (open ? '' : 'off')} {...named(open ? 'Silenciar' : 'Activar micro')} disabled={busy} onClick={mic.toggle}>
        <Icon name={open ? 'mic' : 'micOff'} size={size} />
      </button>}
    <button className={kind + (deaf ? 'off' : '')} {...named(deaf ? 'Dejar de ensordecer' : 'Ensordecer')} disabled={busy} onClick={mic.toggleDeaf}>
      <Icon name={deaf ? 'deaf' : 'headphones'} size={size} />
    </button>
  </>
}

/** The camera and the screen, each with its options beside it. */
export function MediaButtons({ camera, screen, busy, size = 23 }: { camera: Camera; screen: ScreenShare; busy: boolean; size?: number }) {
  const [menu, setMenu] = useState<'cam' | 'share' | null>(null)
  const close = () => setMenu(null)
  const box = useDismiss<HTMLSpanElement>(!!menu, close)
  const split = (kind: 'cam' | 'share', label: string, button: ReactNode, options: ReactNode) => (
    <span className={`split ${kind}`} ref={menu === kind ? box : undefined}>
      {button}
      <button className="more" {...named(label)} aria-expanded={menu === kind} disabled={busy || (kind === 'share' && screen.sharing)}
        onClick={() => setMenu(menu === kind ? null : kind)}>
        <Icon name="down" size={14} />
      </button>
      {menu === kind && <span className="menu">{options}</span>}
    </span>
  )
  return <>
    {split('cam', 'Opciones de cámara',
      <button className={camera.on ? 'on' : ''} {...named(camera.on ? 'Apagar cámara' : 'Encender cámara')} disabled={busy}
        onClick={() => { close(); camera.toggle() }}><Icon name="cam" size={size} /></button>,
      <>
        <button onClick={() => { close(); camera.preview() }}>Vista previa de la cámara</button>
        {camera.blurs && <label><input type="checkbox" checked={!!camera.blur} onChange={camera.toggleBlur} />Desenfocar fondo</label>}
      </>)}
    {split('share', 'Resolución de la pantalla compartida',
      <button className={screen.sharing ? 'on' : ''} {...named(screen.sharing ? 'Dejar de compartir' : 'Compartir pantalla')} disabled={busy}
        onClick={() => { close(); screen.toggle() }}><Icon name="screen" size={size} /></button>,
      Object.entries(SCREEN).map(([id, q]) => (
        <button key={id} value={id} title={q.label} aria-pressed={screen.preset === id} onClick={() => {
          if (!isPreset(id)) return
          box.current?.querySelector<HTMLButtonElement>('.more')?.focus()
          close()
          screen.choose(id)
        }}>
          {q.height}p · {q.fps} fps {screen.preset === id && <span aria-hidden="true">✓</span>}
        </button>
      )))}
  </>
}
