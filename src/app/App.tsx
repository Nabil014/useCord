// Who you are: loading, signed out, or in.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import type { Me } from '../../shared/schema.ts'
import { Login } from '../features/auth/index.ts'
import { DAY, ENTER, JOIN, LANDING, START } from '../lib/address.ts'
import { api, ApiError, messageOf } from '../lib/api.ts'
import { startSession } from '../store/store.ts'
import { Button } from '../ui/Button.tsx'
import { Logo } from '../ui/Icon.tsx'

const Problem = ({ text, onRetry }: { text: string; onRetry: () => void }) =>
  <main className="grid min-h-dvh place-items-center bg-surface p-5"><div className="grid justify-items-center gap-4 text-center"><Logo size={56} /><p role="alert">{text}</p><Button look="primary" onClick={onRetry}>Reintentar</Button></div></main>
/** A part that is downloaded only by who needs it. */
const part = <P extends object>(load: () => Promise<React.ComponentType<P>>) => lazy(() => load().then((c) => ({ default: c }),
  () => ({ default: (() => <Problem text="No se pudo cargar. Revisa tu conexión." onRetry={() => location.reload()} />) as React.ComponentType<P> })))
const home = () => import('./Home.tsx').then((m) => m.Home)
const Home = part(home)
const Start = part(() => import('../features/start/index.ts').then((m) => m.Start))
const Landing = part(() => import('../features/landing/index.ts').then((m) => m.Landing))

/** Who has been in from this browser will most likely be in again: the app is downloaded meanwhile. */
const BEEN = 'usecord:been-in'
const beenIn = () => { try { return localStorage.getItem(BEEN) !== null } catch { return true } }
const hashHas = () => /^#(invite|reset)=/.test(location.hash)

export function App() {
  const [userId, setUserId] = useState<string | null>() // undefined: loading, null: signed out
  const [admin, setAdmin] = useState(false)
  const [failed, setFailed] = useState('')
  const [path, go] = useLocation()
  const [invited, setInvited] = useState(hashHas)
  useEffect(() => {
    const changed = () => setInvited(hashHas())
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])
  /** `left`: you chose to. If the session ended by itself, you come back to where you were. */
  const signedOut = (left = false) => {
    // What was left half written is only for who wrote it.
    void import('../features/chat/index.ts').then((m) => m.clearDrafts())
    document.documentElement.dataset.theme = 'oficina' // Outside, every office looks the same.
    setUserId(null)
    if (left) go(DAY, { replace: true })
  }
  const load = useCallback(() => {
    setFailed('')
    if (beenIn()) void home().catch(() => {}) // Both at the same time: it opens sooner.
    api<Me>('/me').then((me) => {
      startSession(me)
      document.documentElement.dataset.theme = me.server.theme // Before anything is drawn: later, the colors would be seen changing.
      try { localStorage.setItem(BEEN, '1') } catch { /* It only opens a little later. */ }
      setAdmin(!!me.user.admin)
      setUserId(me.user.id)
    },
      (e) => (e instanceof ApiError && e.status === 401 ? signedOut() : setFailed(messageOf(e))))
  }, [])
  useEffect(load, [load])
  if (failed) return <Problem text={failed} onRetry={load} />
  if (userId === undefined) return null
  if (path === LANDING || (!userId && path === DAY && !invited)) return <Suspense><Landing inside={!!userId} /></Suspense>
  if (!userId) {
    return <Login key={path === JOIN ? 'join' : 'enter'} joining={path === JOIN} onHome={() => setInvited(false)} onDone={(first) => {
      setUserId(undefined)
      setInvited(false)
      if (first) go(START, { replace: true })
      else if (path === ENTER || path === JOIN) go(DAY, { replace: true })
      load()
    }} />
  }
  if (path === START && admin) return <Suspense><Start onDone={() => { go(DAY, { replace: true }); setUserId(undefined); load() }} /></Suspense>
  return <Suspense><Home key={userId} onSignedOut={signedOut} /></Suspense>
}
