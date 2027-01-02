// Signing in, your account and your profile.
import { z } from 'zod'
import type { Category, Channel, Unread } from './channels.ts'
import { name, password, email, type User } from './common.ts'
import type { Message } from './messages.ts'
import type { HelpRequest, Task } from './requests.ts'
import type { Member, Role, Position, ServerProfile } from './team.ts'

export const credentials = z.object({ name, password })
const invite = z.string('Falta la invitación.').trim().min(1, 'Falta la invitación.').max(64)
export const registration = credentials.extend({ invite, email })
export const googleHeader = z.object({ alg: z.literal('RS256'), kid: z.string().min(1).max(255), crit: z.undefined().optional() })
export const googleIdentity = z.object({
  iss: z.enum(['https://accounts.google.com', 'accounts.google.com']), aud: z.string(), exp: z.number(), iat: z.number(),
  sub: z.string().min(1).max(255), email, email_verified: z.literal(true), nonce: z.string().length(64),
})
export const googleProof = z.object({ credential: z.string().min(1).max(8192) })
const secondStep = z.string().trim().max(32)
export const googleLogin = googleProof.extend({ code: secondStep.optional(), registration: z.object({ name, invite }).optional() })
export const login = z.object({ name: z.string().trim().max(254), password: z.string().max(200), code: secondStep.optional() })
export const AVAILABILITY = { available: 'Disponible', away: 'Ausente', busy: 'Ocupado', dnd: 'No molestar' }
export type Availability = keyof typeof AVAILABILITY
export const profile = z.object({ name, status: z.string().trim().max(80, 'El estado admite hasta 80 caracteres.'),
  availability: z.enum(Object.keys(AVAILABILITY) as Availability[], 'Estado no válido.').optional() })
const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Color no válido.')
/** An animated banner is kept whole, so it weighs more than a crop. */
export const MAX_BANNER_MB = 10
export const MAX_ANIMATED_AVATAR_MB = 5
/** Keep GIFs and WebPs with the animation flag intact. */
export function animatedImage(head: Uint8Array) {
  const text = String.fromCharCode(...head.subarray(0, 21))
  return /^(GIF87a|GIF89a)/.test(text) || (text.startsWith('RIFF') && text.slice(8, 16) === 'WEBPVP8X' && !!(head[20]! & 2))
}
export const avatarImage = z.instanceof(Uint8Array).refine(data => {
  const gif = String.fromCharCode(...data.subarray(0, 3)) === 'GIF'
  return !gif || (animatedImage(data) && data.length >= 29 && data.includes(0x2c, 13) && data.at(-1) === 0x3b)
}, 'El GIF está incompleto.')
/** The two colors of your profile card. */
export const profileColors = z.object({ color, accent: color })
/** How your name is drawn on your profile card, and what surrounds your photo there. */
export const LETTERINGS = { normal: 'Normal', pixel: 'Píxel', gothic: 'Gótica', neon: 'Neón', comic: 'Cómic', poster: 'Cartel' }
export const FRAMES = { none: 'Ninguno', cord: 'Cordón', orbit: 'Órbita', pixel: 'Píxel' }
export type Lettering = keyof typeof LETTERINGS
export type Frame = keyof typeof FRAMES
export const profileLook = z.object({
  lettering: z.enum(Object.keys(LETTERINGS) as Lettering[], 'Estilo del nombre no válido.'),
  frame: z.enum(Object.keys(FRAMES) as Frame[], 'Marco no válido.'),
})
export const passwordChange = z.object({ current: z.string().max(200), next: password })
export const reset = z.object({ code: z.string().max(64), password })
export const confirmation = z.object({ password: z.string().max(200) })
export const totpCode = z.object({ code: secondStep })
export interface Me { server: ServerProfile; user: User & { twoStep: number; email: string | null; google: boolean }; channels: Channel[]; categories: Category[]; roles: Role[]; positions: Position[]; members: Member[]; maxUpload: number; unread: Record<string, Unread>
  /** Channels this person silenced: no sound or notification from them. */
  muted: string[]
  requests: HelpRequest[]; tasks: Task[]
  /** Recent announcements you haven't confirmed, oldest first. */
  announcements: Message[] }
