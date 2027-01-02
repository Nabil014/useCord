// The live connection: it brings what happens on the server and says where you are. It comes back by itself when it drops.
import { useEffect } from 'react'
import type { ClientEvent, Me, ServerEvent } from '../../shared/schema.ts'
import { api, ApiError } from '../lib/api.ts'
import type { AppEvent, Subscribe } from '../lib/events.ts'
import { updateChannels } from '../store/actions.ts'
import { get, set, teamData, usePick } from '../store/store.ts'
import { receive } from './receive.ts'

let socket: WebSocket | null = null
const listeners = new Set<(e: AppEvent) => void>()

/** Nothing is kept for later: without connection, it isn't said. */
export const tell = (e: ClientEvent) => { if (socket?.readyState === 1) socket.send(JSON.stringify(e)) }
export const subscribe: Subscribe = (f) => { listeners.add(f); return () => { listeners.delete(f) } }

const sayVoice = () => { const { callId, media } = get(); tell({ t: 'voice', channelId: callId, ...media }) }
const sayVisible = () => tell({ t: 'visible', visible: !document.hidden })

/** What changed while it was down. */
const catchUp = () => api<Me>('/me').then((me) => {
  const { channels, ...rest } = teamData(me)
  set(rest)
  updateChannels(channels)
}).catch(() => {})

export function useConnection(onSignedOut: () => void) {
  useEffect(() => {
    let stopped = false, retry = 0, timer: ReturnType<typeof setTimeout>, opened = false
    const connect = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
      socket = ws
      ws.onopen = () => {
        retry = 0
        set({ connected: true })
        sayVoice()
        sayVisible()
        // Also the first time: a message may have arrived between loading the chat and connecting.
        for (const f of listeners) f({ t: 'reconnected' })
        if (opened) catchUp()
        opened = true
      }
      ws.onmessage = ({ data }) => {
        const e = JSON.parse(data) as ServerEvent
        receive(e)
        for (const f of listeners) f(e)
      }
      ws.onclose = async () => {
        if (stopped) return
        set({ connected: false })
        try { await api('/me') } catch (e) { if (e instanceof ApiError && e.status === 401) return onSignedOut() }
        if (!stopped) timer = setTimeout(connect, Math.min(15_000, 500 * 2 ** retry++))
      }
    }
    connect()
    document.addEventListener('visibilitychange', sayVisible)
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', sayVisible); socket?.close() }
  }, [])

  const { callId, entry, media } = usePick('callId', 'entry', 'media')
  const micOff = entry.muted || entry.deaf
  useEffect(() => {
    if (!callId) set({ media: { muted: micOff, deaf: entry.deaf, camera: false } })
  }, [callId, micOff, entry.deaf])
  useEffect(sayVoice, [callId, media.muted, media.deaf, media.camera])
}
