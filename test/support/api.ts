// A throwaway server and the few calls the API tests need.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { createApp, type Options } from '../../server/app.ts'

type Socket = WebSocket & { events: any[] }
export const until = async (check: () => unknown) => {
  for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 10)) }
  assert.fail('timed out')
}

export async function startApi(options: Partial<Options> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'usecord-'))
  const app = await createApp({ dataDir: dir, livekit: { url: 'ws://x', internalUrl: 'http://127.0.0.1:1', key: 'k', secret: 's'.repeat(32) }, ...options })
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`

  async function call(cookie: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const raw = body instanceof Buffer
    const res = await fetch(base + path, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers },
      body: raw ? new Uint8Array(body as Buffer) : body ? JSON.stringify(body) : null,
    })
    const text = await res.text()
    let data: any = text
    try { data = JSON.parse(text) } catch { /* a file */ }
    return { status: res.status, data, headers: res.headers, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' }
  }
  const socket = (cookie: string, origin = base) => new Promise<Socket>((done, fail) => {
    const ws = Object.assign(new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie }, origin }), { events: [] as any[] })
    ws.on('message', (d) => ws.events.push(JSON.parse(String(d))))
    ws.on('open', () => done(ws)).on('error', fail)
  })
  const admin = (await call(null, 'POST', '/api/register', { email: crypto.randomUUID() + '@example.com', name: 'Ana', password: 'password1', invite: app.firstInvite! })).cookie
  const join_ = async (name: string) => {
    const { code } = (await call(admin, 'POST', '/api/invites', { uses: 1 })).data
    return (await call(null, 'POST', '/api/register', { email: crypto.randomUUID() + '@example.com', name, password: 'password2', invite: code })).cookie
  }
  const close = async () => { await app.close(); await rm(dir, { recursive: true }) }
  return { call, socket, admin, join: join_, close }
}
export type Api = Awaited<ReturnType<typeof startApi>>
