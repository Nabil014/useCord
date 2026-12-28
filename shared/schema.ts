// The contract between the browser and the server: what each side may send.
import { z } from 'zod'

const id = z.uuid('Identificador no válido.')
export const channelType = z.enum(['text', 'voice'], 'Tipo de canal no válido.')

const name = z.string().trim().regex(/^[\p{L}\p{N}_. -]{2,32}$/u, 'El nombre debe tener entre 2 y 32 letras o números.')
const password = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(200, 'La contraseña es demasiado larga.')
export const credentials = z.object({ name, password })
export const registration = credentials.extend({ invite: z.string('Falta la invitación.').trim().max(64) })
const secondStep = z.string().trim().max(32)
export const login = z.object({ name: z.string().trim().max(64), password: z.string().max(200), code: secondStep.optional() })
export const AVAILABILITY = { available: 'Disponible', away: 'Ausente', busy: 'Ocupado', dnd: 'No molestar' }
export type Availability = keyof typeof AVAILABILITY
export const profile = z.object({ name, status: z.string().trim().max(80, 'El estado admite hasta 80 caracteres.'),
  availability: z.enum(Object.keys(AVAILABILITY) as Availability[], 'Estado no válido.').optional() })
/** The line under a voice room's name; empty removes it. */
export const roomStatus = z.object({ status: z.string().trim().max(60, 'El estado de la sala admite hasta 60 caracteres.') })
export const passwordChange = z.object({ current: z.string().max(200), next: password })
export const reset = z.object({ code: z.string().max(64), password })
export const confirmation = z.object({ password: z.string().max(200) })
export const totpCode = z.object({ code: secondStep })
export const logPage = z.object({ before: z.coerce.number().int().positive().optional() })
export const newInvite = z.object({ uses: z.int().min(1).max(100).default(1) }).default({ uses: 1 })
const title = z.string().trim().min(1, 'El nombre debe tener entre 1 y 40 caracteres.').max(40, 'El nombre debe tener entre 1 y 40 caracteres.')
const roleIds = z.array(id).max(50)
const maxPeople = z.int().min(2, 'El límite de personas va de 2 a 100.').max(100, 'El límite de personas va de 2 a 100.')
const maxScreens = z.int().min(0, 'El límite de pantallas va de 0 a 10.').max(10, 'El límite de pantallas va de 0 a 10.')
export const newChannel = z.object({
  name: title,
  type: channelType,
  categoryId: id.nullable().default(null),
  private: z.boolean().default(false),
  roles: roleIds.default([]),
  temporary: z.boolean().default(false),
})
export const channelChanges = z.object({
  name: title, private: z.boolean(), roles: roleIds, maxPeople, maxScreens,
}).partial()
export const named = z.object({ name: title })
/** `positions`: the role inside each team. Teams left out keep the one they had. */
export const memberRoles = z.object({ roles: roleIds, positions: z.record(id, id.nullable()).optional() })
export const newPosition = z.object({ name: title, manages: z.boolean().default(false) })
export const positionChanges = z.object({ name: title, manages: z.boolean() }).partial()
export const layout = z.object({
  categories: z.array(id).max(100),
  channels: z.array(z.object({ id, categoryId: id.nullable() })).max(500),
})
const text = z.string().trim().max(4000, 'El mensaje supera los 4000 caracteres.')
export const REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🙏', '😮'] as const
const messageId = z.int().positive()
export const newMessage = z.object({
  text: text.default(''),
  fileId: id.optional(),
  replyTo: messageId.optional(),
}).refine((m) => m.text || m.fileId, 'El mensaje está vacío.')
export const participant = z.object({ id, user: id })
export const move = z.object({ to: id })
export const editMessage = z.object({ text })
export const reaction = z.object({ emoji: z.enum(REACTIONS, 'Reacción no válida.') })
export const read = z.object({ id: messageId })
export const search = z.object({ q: z.string().trim().min(2, 'Escribe al menos 2 letras.').max(100) })
export const history = z.object({
  before: z.coerce.number().int().positive().optional(),
  /** Everything from this message on, to jump to a search result. */
  since: z.coerce.number().int().positive().optional(),
})
export const upload = z.object({ name: z.string().default('archivo') })
export const byId = z.object({ id })
export const byMessage = z.object({ id: z.coerce.number('Identificador no válido.').int().positive() })
/** Which room you are in, and whether your microphone and your sound are off there. */
export const clientEvent = z.object({ t: z.literal('voice'), channelId: id.nullable(), muted: z.boolean().default(false), deaf: z.boolean().default(false), camera: z.boolean().default(false) })

export type ChannelType = z.infer<typeof channelType>
export type ClientEvent = z.infer<typeof clientEvent>
export interface User { id: string; name: string; admin: number }
/** `avatar` counts photo changes, 0 is no photo. */
export interface Member extends User { positions: Record<string, string>; roles: string[]; status: string; availability: Availability; avatar: number; twoStep: number }
export interface LogEntry { id: number; actor: string; action: string; target: string; created: number }
export interface Role { id: string; name: string }
/** A role inside a team, such as "Team Leader". With `manages`, it runs that team's members, rooms and private channels. */
export interface Position { id: string; name: string; manages: number }
export interface Category { id: string; name: string }
export interface Channel {
  id: string; name: string; type: ChannelType; categoryId: string | null
  private: number; temporary: number; maxPeople: number; maxScreens: number
  /** A private conversation between two people; `name` and `peer` are the other one. */
  direct: number; peer?: string
  /** Teams that can see a private channel. Only sent to those who can edit it. */
  roles?: string[]
  /** Whether you can edit and moderate it. */
  manage?: boolean
}
export interface Message {
  id: number; channelId: string; userId: string; author: string; text: string; created: number
  fileId: string | null; fileName: string | null; fileMime: string | null; fileSize: number | null
  edited: number | null
  /** The quoted message; `replyAuthor` is null if it was deleted. */
  replyTo: number | null; replyAuthor: string | null; replyText: string | null
  reactions: { emoji: string; users: string[] }[]
  mentions: string[]
}
export interface Unread { count: number; mentions: number }
export type SearchResult = Message
export const serverUpdate = named.extend({ photo: z.base64('Imagen no válida.').nullable().optional() })
export interface ServerProfile { name: string; avatar: number }
export interface Me { server: ServerProfile; user: User & { twoStep: number }; channels: Channel[]; categories: Category[]; roles: Role[]; positions: Position[]; members: Member[]; maxUpload: number; unread: Record<string, Unread> }
/** `muted`, `deaf`, `cameras` and `topics` (each room's status) only cover rooms you can see. */
export interface Presence { t: 'presence'; online: string[]; voice: Record<string, string>; muted: string[]; deaf: string[]; cameras: string[]; topics: Record<string, string> }
export type ServerEvent =
  | Presence
  | { t: 'server'; server: ServerProfile }
  | { t: 'channels'; channels: Channel[]; categories: Category[] }
  | { t: 'members'; members: Member[] }
  | { t: 'roles'; roles: Role[] }
  | { t: 'positions'; positions: Position[] }
  | { t: 'message'; message: Message }
  | { t: 'message-updated'; message: Message }
  | { t: 'message-deleted'; id: number; channelId: string }
  /** What a moderator did to you in a call. */
  | { t: 'muted'; channelId: string }
  | { t: 'move'; from: string; channelId: string }
