import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { googleIdentity } from '../shared/schema.ts'

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

export async function verifyGoogle(credential: string, clientId: string, getKey: JWTVerifyGetKey = keys) {
  const { payload } = await jwtVerify(credential, getKey, {
    algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId, requiredClaims: ['exp'], maxTokenAge: '10m',
  })
  return googleIdentity.parse(payload)
}
