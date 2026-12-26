// The contract between the browser and the server: what each side may send.
import { z } from 'zod'

const id = z.uuid('Identificador no válido.')
export const channelType = z.enum(['text', 'voice'], 'Tipo de canal no válido.')

export const credentials = z.object({
  name: z.string().trim().regex(/^[\p{L}\p{N}_. -]{2,32}$/u, 'El nombre debe tener entre 2 y 32 letras o números.'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(200, 'La contraseña es demasiado larga.'),
})
export const registration = credentials.extend({ invite: z.string('Falta la invitación.').trim().max(64) })
export const login = z.object({ name: z.string().trim().max(64), password: z.string().max(200) })
export const newInvite = z.object({ uses: z.int().min(1).max(100).default(1) }).default({ uses: 1 })
export const newChannel = z.object({
  name: z.string().trim().min(1, 'El nombre debe tener entre 1 y 40 caracteres.').max(40, 'El nombre debe tener entre 1 y 40 caracteres.'),
  type: channelType,
})
export const newMessage = z.object({
  text: z.string().trim().max(4000, 'El mensaje supera los 4000 caracteres.').default(''),
  fileId: id.optional(),
}).refine((m) => m.text || m.fileId, 'El mensaje está vacío.')
export const history = z.object({ before: z.coerce.number().int().positive().optional() })
export const upload = z.object({ name: z.string().default('archivo') })
export const byId = z.object({ id })
export const byMessage = z.object({ id: z.coerce.number('Identificador no válido.').int().positive() })
export const clientEvent = z.object({ t: z.literal('voice'), channelId: id.nullable() })

export type ChannelType = z.infer<typeof channelType>
export type ClientEvent = z.infer<typeof clientEvent>
export interface User { id: string; name: string; admin: number }
export interface Channel { id: string; name: string; type: ChannelType }
export interface Message {
  id: number; channelId: string; userId: string; author: string; text: string; created: number
  fileId: string | null; fileName: string | null; fileMime: string | null; fileSize: number | null
}
export interface Me { user: User; channels: Channel[]; members: User[]; maxUpload: number }
export interface Presence { t: 'presence'; online: string[]; voice: Record<string, string> }
export type ServerEvent =
  | Presence
  | { t: 'channels'; channels: Channel[] }
  | { t: 'members'; members: User[] }
  | { t: 'message'; message: Message }
  | { t: 'message-deleted'; id: number; channelId: string }
