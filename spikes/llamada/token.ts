// A token for the local test room.  node --env-file=../../.env token.ts <name>
import { AccessToken } from 'livekit-server-sdk'

const token = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity: process.argv[2] ?? 'ana' })
token.addGrant({ roomJoin: true, room: 'rust-manual' })
console.log(await token.toJwt())
