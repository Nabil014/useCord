import { useState } from 'react'
import { api, messageOf } from '../../lib/api.ts'
import { Button } from '../../ui/Button.tsx'
import { Check } from '../../ui/Field.tsx'
import { part } from '../../ui/Section.tsx'
import { Hint, Result, type Message } from '../../ui/Text.tsx'
import type { Push } from '../push/index.ts'

const PUSH_HELP = {
  blocked: 'Los avisos están bloqueados. Permítelos para esta página en los ajustes del navegador o del sistema, y recarga.',
  install: 'En iPhone y iPad, pulsa Compartir → «Añadir a pantalla de inicio», abre useCord desde ese icono y activa aquí los avisos.',
  unsupported: 'Este navegador no admite avisos.',
}

export function Notices({ push }: { push: Push }) {
  const [message, setMessage] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)
  const attempt = async (work: () => Promise<unknown>, done = '') => {
    setBusy(true); setMessage(null)
    try { await work(); if (done) setMessage({ text: done }) }
    catch (e) { setMessage({ text: messageOf(e), bad: true }) }
    setBusy(false)
  }
  const { state } = push
  return (
    <div className={part} role="group" aria-label="Avisos"><h3 className="text-lg font-bold">Avisos</h3>
      {state !== 'on' && state !== 'off' ? <Hint>{PUSH_HELP[state]}</Hint> : <>
        <Check checked={state === 'on'} disabled={busy}
          onChange={() => attempt(state === 'on' ? push.disable : push.enable)}>Avisos en este dispositivo</Check>
        {state === 'on' && <Check checked={push.preview} disabled={busy}
          onChange={(e) => attempt(() => push.setPreview(e.target.checked))}>Mostrar el texto del mensaje</Check>}
        <Hint>Menciones y mensajes privados, también con useCord cerrado. El texto se ve en la pantalla bloqueada.</Hint>
        {state === 'on' && <Button className="justify-self-start" disabled={busy} onClick={() => attempt(() => api('/push/test', { method: 'POST' }), 'Aviso enviado.')}>Enviar aviso de prueba</Button>}
      </>}
      <Result message={message} />
    </div>
  )
}
