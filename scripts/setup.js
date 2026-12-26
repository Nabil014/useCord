// Creates .env with random LiveKit credentials. Never overwrites an existing one.
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'

if (existsSync('.env')) {
  console.log('.env ya existe; no se ha cambiado.')
} else {
  const key = 'API' + randomBytes(6).toString('hex')
  const secret = randomBytes(32).toString('hex')
  writeFileSync('.env', `PORT=3000
LIVEKIT_URL=ws://localhost:7880
LIVEKIT_INTERNAL_URL=http://localhost:7880
LIVEKIT_API_KEY=${key}
LIVEKIT_API_SECRET=${secret}
MAX_UPLOAD_MB=200
`, { mode: 0o600 })
  console.log('.env creado.')
}
