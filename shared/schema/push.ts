// Notices with the app closed.
import { z } from 'zod'

/** The services that browsers use. The server calls these addresses, so no others are accepted. */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|([\w-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/
const isPushService = (address: string) => {
  if (!URL.canParse(address)) return false
  const { protocol, host, username, password } = new URL(address) // `host` includes the port, if it isn't the usual one.
  return protocol === 'https:' && !username && !password && PUSH_HOSTS.test(host)
}
export const pushSubscription = z.object({
  endpoint: z.string().max(2000).refine(isPushService, 'Este navegador usa un servicio de avisos que no se admite.'),
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{87}=?$/), auth: z.string().regex(/^[\w-]{22}(==)?$/) }),
  /** Whether the notice includes the text of the message. */
  preview: z.boolean(),
})
