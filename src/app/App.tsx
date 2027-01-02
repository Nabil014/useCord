// Who you are: loading, signed out, or in.
import { useCallback, useEffect, useState } from 'react'
import type { Me } from '../../shared/schema.ts'
import { Login } from '../features/auth/index.ts'
import { clearDrafts } from '../features/chat/index.ts'
import { api, ApiError, messageOf } from '../lib/api.ts'
import { startSession } from '../store/store.ts'
import { Logo } from '../ui/Icon.tsx'
import { Home } from './Home.tsx'

export function App() {
  const [userId, setUserId] = useState<string | null>() // undefined: loading, null: signed out
  const [failed, setFailed] = useState('')
  const signedOut = () => { clearDrafts(); setUserId(null) }
  const load = useCallback(() => {
    setFailed('')
    api<Me>('/me').then((me) => { startSession(me); setUserId(me.user.id) },
      (e) => (e instanceof ApiError && e.status === 401 ? signedOut() : setFailed(messageOf(e))))
  }, [])
  useEffect(load, [load])
  if (failed) return <main className="failed"><div><Logo size={56} /><p>{failed}</p><button className="primary" onClick={load}>Reintentar</button></div></main>
  if (userId === undefined) return null
  if (!userId) return <Login onDone={load} />
  return <Home key={userId} onSignedOut={signedOut} />
}
