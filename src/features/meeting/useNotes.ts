// A room's notes while you write in them: what others write arrives in between, and nothing of yours is lost.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { mergeText } from '../../../shared/mergeText.ts'
import type { Notes } from '../../../shared/schema.ts'
import { api, messageOf } from '../../lib/api.ts'
import { moveCaret } from './caret.ts'

const SAVE_MS = 500, RETRY_MS = 3000

export function useNotes(channelId: string, server: Notes, box: RefObject<HTMLTextAreaElement | null>) {
  const [text, setText] = useState(server.text)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const now = useRef({ known: server, local: server.text, latest: server, busy: false, gone: false, timer: undefined as ReturnType<typeof setTimeout> | undefined })
  const caret = useRef<[number, number] | null>(null)

  /** Your text, with someone else's change in it. */
  const put = (next: string) => {
    const s = now.current, el = box.current
    if (next === s.local) return
    if (el && document.activeElement === el) caret.current = [moveCaret(s.local, next, el.selectionStart), moveCaret(s.local, next, el.selectionEnd)]
    s.local = next
    setText(next)
  }
  useLayoutEffect(() => { if (caret.current) { box.current?.setSelectionRange(...caret.current); caret.current = null } }, [text])
  const take = (next: Notes) => {
    const s = now.current
    if (next.version <= s.known.version) return
    put(mergeText(s.known.text, next.text, s.local))
    s.known = next
  }
  const save = useCallback(async () => {
    const s = now.current
    clearTimeout(s.timer)
    s.timer = undefined
    if (s.busy || s.local === s.known.text) return
    const sent = s.local
    s.busy = true
    try {
      const saved = await api<Notes>(`/voice/${channelId}/notes`, { method: 'PUT', body: { base: s.known.text, text: sent } })
      put(mergeText(sent, saved.text, s.local))
      s.known = saved
      setError('')
    } catch (e) {
      setError(`No se guardó lo último. ${messageOf(e)}`)
      s.timer = s.gone ? undefined : setTimeout(save, RETRY_MS)
    }
    s.busy = false
    take(s.latest)
    setSaving(s.local !== s.known.text)
    if (s.local !== s.known.text && !s.timer) s.timer = setTimeout(save, s.gone ? 0 : SAVE_MS)
  }, [channelId])
  useEffect(() => { const s = now.current; s.latest = server; if (!s.busy) take(server) }, [server])
  useEffect(() => { now.current.gone = false; return () => { now.current.gone = true; void save() } }, [save])

  const write = (next: string) => {
    const s = now.current
    s.local = next
    setText(next)
    setSaving(true)
    s.timer ??= setTimeout(save, SAVE_MS)
  }
  return { text, write, error, saving }
}
