import { useState } from 'react'
import { api, messageOf } from '../../lib/api.ts'
import type { Push } from '../push/index.ts'

const PUSH_HELP = {
  blocked: 'Los avisos están bloqueados. Permítelos para esta página en los ajustes del navegador o del sistema, y recarga.',
  install: 'En iPhone y iPad, pulsa Compartir → «Añadir a pantalla de inicio», abre useCord desde ese icono y activa aquí los avisos.',
  unsupported: 'Este navegador no admite avisos.',
}

export function Notices({ push }: { push: Push }) {
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const attempt = async (work: () => Promise<unknown>, done = '') => {
    setBusy(true); setMessage(null)
    try { await work(); if (done) setMessage({ text: done }) }
    catch (e) { setMessage({ text: messageOf(e), bad: true }) }
    setBusy(false)
  }
  const { state } = push
  return (
    <div className="sounds" role="group" aria-label="Avisos"><h3>Avisos</h3>
      {state !== 'on' && state !== 'off' ? <p className="hint">{PUSH_HELP[state]}</p> : <>
        <label className="check"><input type="checkbox" checked={state === 'on'} disabled={busy}
          onChange={() => attempt(state === 'on' ? push.disable : push.enable)} />Avisos en este dispositivo</label>
        {state === 'on' && <label className="check"><input type="checkbox" checked={push.preview} disabled={busy}
          onChange={(e) => attempt(() => push.setPreview(e.target.checked))} />Mostrar el texto del mensaje</label>}
        <p className="hint">Menciones y mensajes privados, también con useCord cerrado. El texto se ve en la pantalla bloqueada.</p>
        {state === 'on' && <button type="button" disabled={busy} onClick={() => attempt(() => api('/push/test', { method: 'POST' }), 'Aviso enviado.')}>Enviar aviso de prueba</button>}
      </>}
      {message && <p className={message.bad ? 'error' : 'ok'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
    </div>
  )
}
