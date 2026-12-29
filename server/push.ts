// Web Push: notices that arrive with useCord closed. The browser's maker (Google, Apple, Mozilla or Microsoft)
// delivers them, encrypted for the device.
import { generateVAPIDKeys, sendNotification, type PushSubscription, type RequestOptions } from 'web-push'
import type { openDb } from './db.ts'

export type SendPush = (to: PushSubscription, payload: string, options: RequestOptions) => Promise<unknown>
/** What `public/sw.js` shows. */
export interface Notice { title: string; body: string; tag: string; channel?: string
  /** Replaces an earlier one without a sound. */
  quiet?: boolean }
export interface Device { endpoint: string; p256dh: string; auth: string }

export function createPush(db: ReturnType<typeof openDb>, contact: string, deliver: SendPush = sendNotification) {
  // Made once: with other keys, every device would have to subscribe again.
  db.together(() => {
    if (db.one('SELECT 1 FROM push_keys')) return
    const { publicKey, privateKey } = generateVAPIDKeys()
    db.run('INSERT INTO push_keys (id, public, private) VALUES (1,?,?)', publicKey, privateKey)
  })
  const keys = db.one<{ public: string; private: string }>('SELECT public, private FROM push_keys')!
  let closed = false
  return {
    publicKey: keys.public,
    /** Whether the service took it. Never throws: a notice that fails must not break what caused it. */
    async send({ endpoint, p256dh, auth }: Device, notice: Notice, ttl: number) {
      try {
        await deliver({ endpoint, keys: { p256dh, auth } }, JSON.stringify(notice), {
          vapidDetails: { subject: contact, publicKey: keys.public, privateKey: keys.private },
          TTL: ttl, urgency: 'high', timeout: 10_000,
          // A device that was off gets only the last notice of each chat.
          topic: notice.tag.replaceAll('-', '').slice(0, 32),
        })
        return true
      } catch (e) {
        const { statusCode, message } = e as { statusCode?: number; message?: string }
        // The person took the permission away or uninstalled the app.
        if (statusCode === 404 || statusCode === 410) { if (!closed) db.run('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint) }
        else console.error(`Aviso no entregado (${new URL(endpoint).host}):`, statusCode ?? message) // The rest of the address is a secret.
        return false
      }
    },
    close: () => { closed = true },
  }
}
