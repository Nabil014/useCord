import type { Request } from 'express'
import { need } from '../../core/http.ts'
import { sha } from '../../core/crypto.ts'
import type { Options } from '../../core/options.ts'
import { verifyGoogle } from './google-token.ts'

/** Accounts that sign in with Google. */
export function createGoogle({ googleClientId, googleKeys }: Options) {
  // Bind Google's nonce to this browser. Keep it through retries of the second step.
  const challenges = new Map<string, number>()

  async function googleAccount(req: Request, credential: string) {
    need(googleClientId, 403, 'El acceso con Google no está configurado.')
    const token = /(?:^|;\s*)googleChallenge=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
    const nonce = sha(token ?? '')
    const retry = 'Vuelve a identificarte con Google.'
    need(challenges.has(nonce), 401, retry)
    const identity = await verifyGoogle(credential, googleClientId, googleKeys).catch(() => null)
    need(identity && identity.nonce === nonce, 401, retry)
    return identity
  }
  function checkChallenge(nonce: string) {
    need((challenges.get(nonce) ?? 0) > Date.now(), 401, 'Vuelve a identificarte con Google.')
  }

  return { googleClientId, challenges, googleAccount, checkChallenge }
}
