// Stands in for Google: signs identity tokens with a key of our own.
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto'

const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')

export function googleSigner(clientId: string) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return {
    publicKey,
    findKey: async (kid: string): Promise<KeyObject | undefined> => kid === 'test' ? publicKey : undefined,
    sign(claims: object = {}, header: object = {}) {
      const now = Math.floor(Date.now() / 1000)
      const body = encode({ alg: 'RS256', kid: 'test', ...header }) + '.' + encode({
        iss: 'https://accounts.google.com', aud: clientId, iat: now, exp: now + 300,
        sub: 'olga-id', email: 'olga@example.com', email_verified: true, ...claims,
      })
      return body + '.' + sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')
    },
  }
}
