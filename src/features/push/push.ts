// Notices outside the page: with useCord on screen the page shows them, and otherwise the server sends them to `public/sw.js`.
import { useEffect, useState } from 'react'
import { api } from '../../lib/api.ts'

/** What this person chose in this browser: with the text of the message, without it, or no notices. */
type Choice = 'text' | 'private' | 'off'
/** `install`: iPhones and iPads only allow it from the home screen. */
export type PushState = 'on' | 'off' | 'blocked' | 'install' | 'unsupported'

const key = (userId: string) => 'push:' + userId
const choiceOf = (userId: string) => localStorage.getItem(key(userId)) as Choice | null
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const stateOf = (userId: string): PushState => {
  if (!canPush()) {
    // An iPad says it is a Mac, but no Mac has a touch screen.
    const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
    return apple && !matchMedia('(display-mode: standalone)').matches ? 'install' : 'unsupported'
  }
  if (Notification.permission === 'denied') return 'blocked'
  const choice = choiceOf(userId)
  return choice && choice !== 'off' && Notification.permission === 'granted' ? 'on' : 'off'
}

let worker: ServiceWorkerRegistration | undefined
/** Whether the server has this browser's subscription. */
let subscribed = false
export const isSubscribed = () => subscribed

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

async function subscribe(preview: boolean) {
  await navigator.serviceWorker.register('/sw.js')
  worker = await navigator.serviceWorker.ready
  const applicationServerKey = bytes((await api<{ key: string }>('/push')).key)
  let subscription = await worker.pushManager.getSubscription()
  const used = subscription?.options.applicationServerKey
  // Made for other keys: the server's database is a new one.
  if (subscription && used && String(new Uint8Array(used)) !== String(applicationServerKey)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
  const { endpoint, keys } = subscription.toJSON()
  await api('/push', { method: 'PUT', body: { endpoint, keys, preview } })
  subscribed = true
}

export interface Push {
  state: PushState
  preview: boolean
  /** Whether they have ever answered, to stop offering it. */
  asked: boolean
  enable: () => Promise<void>
  disable: () => Promise<void>
  setPreview: (on: boolean) => Promise<void>
}

export function usePush(userId: string): Push {
  const [choice, setChoice] = useState(() => choiceOf(userId))
  const [state, setState] = useState(() => stateOf(userId))
  const choose = (next: Choice) => {
    localStorage.setItem(key(userId), next)
    setChoice(next)
    setState(stateOf(userId))
  }
  // Browsers change the subscription now and then, and a new session needs its own.
  useEffect(() => {
    if (stateOf(userId) === 'on') subscribe(choiceOf(userId) === 'text').catch((e) => console.warn('Avisos:', e))
    return () => { subscribed = false }
  }, [userId])
  return {
    state, preview: choice !== 'private', asked: choice !== null,
    enable: async () => {
      // Asked first: Safari only allows it right after the click.
      if (await Notification.requestPermission() !== 'granted') return setState(stateOf(userId))
      const next = choice === 'private' ? 'private' : 'text'
      try { await subscribe(next === 'text') }
      catch (e) {
        console.warn('Avisos:', e)
        throw new Error('Este navegador no pudo activar los avisos. Inténtalo de nuevo o prueba con otro.')
      }
      choose(next)
    },
    disable: async () => {
      await api('/push', { method: 'DELETE' })
      subscribed = false
      choose('off')
      await (await worker?.pushManager.getSubscription())?.unsubscribe().catch(() => {}) // The server has already forgotten it.
    },
    setPreview: async (on) => {
      await subscribe(on)
      choose(on ? 'text' : 'private')
    },
  }
}

/** A notice from the page itself, about a channel or, without one, about your day. Returns how to take it away. */
export function notify(userId: string, title: string, body: string, tag: string, channel: string | null, onClick: () => void): () => void {
  if (!('Notification' in window) || Notification.permission !== 'granted' || choiceOf(userId) === 'off') return () => {}
  if (worker) { // The only way on Android. `sw.js` answers the click.
    const shown = worker.showNotification(title, { body, tag, icon: '/icons/192.png', data: channel ? { channel } : { path: '/' } }).catch(() => {})
    return () => { shown.then(() => clearNotices(tag)) }
  }
  try {
    const note = new Notification(title, { body, tag })
    note.onclick = () => { window.focus(); onClick(); note.close() }
    return () => note.close()
  } catch { return () => {} } // Android, without the worker.
}

/** Takes away this device's notices about something already seen. */
export const clearNotices = async (tag: string) => {
  for (const note of await worker?.getNotifications({ tag }).catch(() => []) ?? []) note.close()
}
