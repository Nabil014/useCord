import { createApp } from './app.js'

const env = process.env
for (const key of ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']) {
  if (!env[key]) { console.error(`Falta ${key}. Ejecuta: npm run setup`); process.exit(1) }
}
const port = Number(env.PORT) || 3000
const { server, firstInvite, close } = await createApp({
  dataDir: env.DATA_DIR || 'data',
  maxUpload: (Number(env.MAX_UPLOAD_MB) || 200) * 1024 * 1024,
  secureCookie: env.PUBLIC_HTTPS === '1',
  trustProxy: env.PUBLIC_HTTPS === '1',
  livekit: {
    url: env.LIVEKIT_URL, internalUrl: env.LIVEKIT_INTERNAL_URL || env.LIVEKIT_URL.replace(/^ws/, 'http'),
    key: env.LIVEKIT_API_KEY, secret: env.LIVEKIT_API_SECRET,
  },
})
server.listen(port, env.HOST || '127.0.0.1', () => {
  console.log(`useCord: http://localhost:${port}`)
  if (firstInvite) console.log(`Crea la cuenta de administrador con esta invitación: ${firstInvite}`)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => close().then(() => process.exit(0)))
