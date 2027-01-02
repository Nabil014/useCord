// Google's identity tokens: JWTs signed with RS256 (RFC 7515 and 7519).
import { createPublicKey, verify, type KeyObject } from 'node:crypto'
import { googleHeader, googleIdentity } from '../../../shared/schema.ts'

const CERTS = 'https://www.googleapis.com/oauth2/v3/certs'
const FRESH = 600_000
const COOLDOWN = 30_000 // Made-up key ids must not make us ask Google every time.
const MAX_AGE = 600
const DRIFT = 60 // Seconds our clock may be behind Google's.

/** Finds Google's public keys by id. They change every few days, so an unknown id asks for them again. */
export function googleKeyFinder() {
  let keys = new Map<string, KeyObject>()
  let fetched = -Infinity
  let pending: Promise<void> | undefined
  async function refresh() {
    const res = await fetch(CERTS, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`Google keys: ${res.status}`)
    const { keys: found } = await res.json() as { keys: (JsonWebKey & { kid: string })[] }
    keys = new Map(found.filter((key) => key.kty === 'RSA').map((key) => [key.kid, createPublicKey({ key, format: 'jwk' })]))
    fetched = Date.now()
  }
  return async (kid: string) => {
    const age = Date.now() - fetched
    if (age > FRESH || (!keys.has(kid) && age > COOLDOWN)) await (pending ??= refresh().finally(() => { pending = undefined }))
    return keys.get(kid)
  }
}
export type FindKey = (kid: string) => Promise<KeyObject | undefined>
const googleKey = googleKeyFinder()

const decode = (part: string): unknown => JSON.parse(Buffer.from(part, 'base64url').toString())

/** The identity inside the token. Throws unless Google signed it for this client a moment ago. */
export async function verifyGoogle(credential: string, clientId: string, findKey: FindKey = googleKey) {
  const [header, payload, signature, ...rest] = credential.split('.')
  if (!header || !payload || !signature || rest.length) throw new Error('Not a signed token')
  // The schema only admits RS256: the token never chooses how it is checked.
  const key = await findKey(googleHeader.parse(decode(header)).kid)
  if (!key || !verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), key, Buffer.from(signature, 'base64url'))) throw new Error('Wrong signature')
  const identity = googleIdentity.parse(decode(payload))
  const now = Date.now() / 1000
  if (identity.aud !== clientId) throw new Error('For another client')
  if (identity.exp <= now || identity.iat < now - MAX_AGE || identity.iat > now + DRIFT) throw new Error('Expired')
  return identity
}
