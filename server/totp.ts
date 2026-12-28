// Time-based one-time codes (RFC 6238), as authenticator apps compute them.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const PERIOD = 30_000

export function newSecret() {
  return [...randomBytes(32)].map((b) => ALPHABET[b % 32]).join('')
}
function bytes(base32: string) {
  const bits = [...base32].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('')
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)))
}
export function codeAt(secret: string, step: number) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', bytes(secret)).update(counter).digest()
  const at = mac[mac.length - 1]! & 15
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
export const stepOf = (now = Date.now()) => Math.floor(now / PERIOD)
/** The time step the code belongs to, or null. A step already used is not accepted again. */
export function verify(secret: string, code: string, used: number, now = Date.now()) {
  for (const step of [stepOf(now) - 1, stepOf(now), stepOf(now) + 1]) { // Clocks drift.
    if (step > used && /^[0-9]{6}$/.test(code) && timingSafeEqual(Buffer.from(code), Buffer.from(codeAt(secret, step)))) return step
  }
  return null
}
