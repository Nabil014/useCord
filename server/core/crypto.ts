import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
export const DAY = 86_400_000
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${((await derive(password, salt, 64)) as Buffer).toString('hex')}`
}
export async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':') as [string, string]
  return timingSafeEqual(Buffer.from(hash, 'hex'), (await derive(password, salt, 64)) as Buffer)
}
