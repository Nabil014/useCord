import { createApp } from './app.ts'

const env = process.env
const required = (key: string) => {
  const value = env[key]
  if (!value) { console.error(`Falta ${key}. Ejecuta: npm run setup`); process.exit(1) }
  return value
}
const url = required('LIVEKIT_URL')
const port = Number(env.PORT) || 3000
const { server, firstInvite, close } = await createApp({
  googleClientId: env.GOOGLE_CLIENT_ID,
  dataDir: env.DATA_DIR || 'data',
  maxUpload: (Number(env.MAX_UPLOAD_MB) || 200) * 1024 * 1024,
  secureCookie: env.PUBLIC_HTTPS === '1',
  trustProxy: env.PUBLIC_HTTPS === '1',
  pushContact: env.PUSH_CONTACT || undefined,
  livekit: {
    url, internalUrl: env.LIVEKIT_INTERNAL_URL || url.replace(/^ws/, 'http'),
    key: required('LIVEKIT_API_KEY'), secret: required('LIVEKIT_API_SECRET'),
  },
})
server.listen(port, env.HOST || '127.0.0.1', () => {
  console.log(`useCord: http://localhost:${port}`)
  if (firstInvite) console.log(`Crea la cuenta de administrador con esta invitación: ${firstInvite}`)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => close().then(() => process.exit(0)))
