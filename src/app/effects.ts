// What the app does by itself while it is open, without drawing anything.
import { useEffect, useRef } from 'react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import type { TeamDay } from '../../shared/schema.ts'
import { isReportTime } from '../features/day/index.ts'
import { clearNotices, isSubscribed, notify } from '../features/push/index.ts'
import { api } from '../lib/api.ts'
import { dayOf } from '../lib/dates.ts'
import { narrow } from '../lib/screen.ts'
import { edit, goTo, visit } from '../store/actions.ts'
import { addressOf, isQuiet, readingOf, ringingOf, waitingOf } from '../store/selectors.ts'
import { get, set, useApp } from '../store/store.ts'
import { followTalk } from '../store/talk.ts'

/** Clicking a notice opens its chat in the tab that is already open. */
function useNoticeClicks() {
  useEffect(() => {
    history.replaceState(null, '', location.pathname + location.hash) // Reloading must not open the notice's chat again.
    const clicked = ({ data }: MessageEvent) => {
      if (data?.t === 'open' && data.path) visit(data.path)
      else if (data?.t === 'open' && get().channels.some((c) => c.id === data.channel)) goTo(data.channel)
    }
    navigator.serviceWorker?.addEventListener('message', clicked)
    return () => navigator.serviceWorker?.removeEventListener('message', clicked)
  }, [])
}

/** The conversation on screen is read, unless the page is out of sight. */
function useReading() {
  const reading = useApp(readingOf)
  useEffect(() => {
    const seen = () => {
      if (document.hidden || !reading) return
      if (get().unread[reading]) set((s) => ({ unread: { ...s.unread, [reading]: { count: 0, mentions: 0 } } }))
      clearNotices(reading)
    }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [reading])
}

/** The address follows what is on screen, and the screen follows the browser's back and forward. */
function useAddress() {
  const path = useApp(addressOf), [address, go] = useLocation(), first = useRef(true)
  useEffect(() => {
    if (location.pathname !== path) go(path, { replace: first.current })
    first.current = false
  }, [path])
  // From the browser itself: what the hook says can be from before the effect above.
  useEffect(() => { if (location.pathname !== addressOf(get())) visit(location.pathname) }, [address])
}

/** Mentions, private messages and requests also show on the browser tab. */
function useTitle() {
  const name = useApp((s) => s.server.name)
  const waiting = useApp((s) => s.channels.reduce((n, c) => n + ((c.direct ? s.unread[c.id]?.count : s.unread[c.id]?.mentions) ?? 0), 0) + waitingOf(s))
  useEffect(() => { document.title = waiting ? `(${waiting}) ${name}` : name }, [waiting, name])
}

/** Out of sight, a private call also shows as a notice. */
function useRinging() {
  const ringing = useApp(ringingOf), presence = useApp((s) => s.presence)
  // Whoever hangs up can ring again.
  useEffect(() => {
    set((s) => ({ ignored: s.ignored.filter((id) => s.channels.some((c) => c.id === id && presence.voice[c.peer!] === id)) }))
  }, [presence])
  useEffect(() => {
    if (!ringing || isQuiet(get()) || !document.hidden || isSubscribed()) return // If it can, the server sends it.
    return notify(get().account.id, `${ringing.name} te está llamando`, '', 'call' + ringing.id, ringing.id, () => {})
  }, [ringing?.id])
}

/** At the end of a working day, once: the report is already written, it only has to be sent. */
function useReportReminder() {
  useEffect(() => {
    const timer = setInterval(async () => {
      const s = get(), today = dayOf(Date.now()), key = 'reporte-' + s.account.id
      if (!isReportTime(new Date()) || localStorage.getItem(key) === today || s.editing || s.callId || isQuiet(s)) return
      const { reports } = await api<TeamDay>('/team/' + today).catch(() => ({ reports: null }))
      if (!reports) return // Without connection: in a minute.
      localStorage.setItem(key, today)
      if (reports.some((r) => r.userId === s.account.id)) return
      toast('¿Cerramos el día?', { duration: 30_000, description: 'Tu reporte ya está armado con lo que hiciste hoy.', action: { label: 'Ver', onClick: () => edit({ kind: 'report' }) } })
    }, 60_000)
    return () => clearInterval(timer)
  }, [])
}

function useEscape() {
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      set({ menu: false, ...(narrow() && { people: { text: false, voice: false } }) })
    }
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [])
}

export function useAppEffects() {
  useNoticeClicks()
  useAddress()
  useReading()
  useTitle()
  useRinging()
  useEscape()
  useReportReminder()
  useEffect(followTalk, [])
  const preparing = useApp((s) => s.preparing)
  useEffect(() => {
    if (!preparing) return
    const timer = setTimeout(() => set({ preparing: null }), 20_000) // If the notice of its end gets lost.
    return () => clearTimeout(timer)
  }, [preparing])
}
