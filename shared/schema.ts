// The contract between the browser and the server: what each side may send.
import { z } from 'zod'
import type { SummaryEvent, Transcribing, TranscriptEvent } from './transcription.ts'

const id = z.uuid('Identificador no válido.')
export const channelType = z.enum(['text', 'voice'], 'Tipo de canal no válido.')

const name = z.string().trim().regex(/^[\p{L}\p{N}_. -]{2,32}$/u, 'El nombre debe tener entre 2 y 32 letras o números.')
const password = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(200, 'La contraseña es demasiado larga.')
export const credentials = z.object({ name, password })
const invite = z.string('Falta la invitación.').trim().min(1, 'Falta la invitación.').max(64)
const email = z.string('Falta el correo electrónico.').trim().toLowerCase().max(254).pipe(z.email('Correo electrónico no válido.'))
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
// A private group. An empty name shows who is in it instead.
const groupName = z.string().trim().max(40, 'El nombre admite hasta 40 caracteres.')
const groupMax = z.int().min(0, 'Límite no válido.').max(10_000, 'Límite no válido.')
const groupPeople = z.array(id).max(1000).refine((ids) => new Set(ids).size === ids.length, 'Persona repetida.')
export const newGroup = z.object({ name: groupName.default(''), people: groupPeople, max: groupMax.default(0) })
export const groupChanges = z.object({ name: groupName, max: groupMax }).partial()
export const addPeople = z.object({ people: groupPeople.refine((ids) => ids.length, 'Elige a alguien.') })
/** `positions`: the role inside each team. Teams left out keep the one they had. */
export const memberRoles = z.object({ roles: roleIds, positions: z.record(id, id.nullable()).optional() })
export const newPosition = z.object({ name: title, manages: z.boolean().default(false) })
export const positionChanges = z.object({ name: title, manages: z.boolean() }).partial()
export const layout = z.object({
  categories: z.array(id).max(100),
  channels: z.array(z.object({ id, categoryId: id.nullable() })).max(500),
})
export const MAX_MESSAGE = 20_000
/** Messages longer than this are shown folded. */
export const LONG_MESSAGE = 4000
const text = z.string().trim().max(MAX_MESSAGE, `El mensaje supera los ${MAX_MESSAGE} caracteres.`)
/** The ones offered first; any other emoji works too. */
export const REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🙏', '😮'] as const
const messageId = z.int().positive()
/** How many files one message carries. */
export const MAX_FILES = 10
export const newMessage = z.object({
  text: text.default(''),
  fileIds: z.array(id).max(MAX_FILES, `Un mensaje admite hasta ${MAX_FILES} archivos.`)
    .refine((ids) => new Set(ids).size === ids.length, 'Archivo no válido.').default([]),
  replyTo: messageId.optional(),
}).refine((m) => m.text || m.fileIds.length, 'El mensaje está vacío.')
export const participant = z.object({ id, user: id })
export const move = z.object({ to: id })
export const editMessage = z.object({ text })
/** The conversation a message is forwarded to. */
export const forward = z.object({ to: id })
/** How many different emojis fit under one message. */
export const MAX_REACTIONS = 20
/** How many messages can be pinned in one conversation. */
export const MAX_PINS = 50
let emojiPattern: RegExp | undefined
/** Exactly one emoji, written the standard way, so that the same one is never counted apart. Built on first use: old browsers can't read it. */
export const isEmoji = (s: string) => (emojiPattern ??= new RegExp('^\\p{RGI_Emoji}$', 'v')).test(s)
/** `super`: the kind that bursts on everyone's screen. */
export const reaction = z.object({ emoji: z.string('Reacción no válida.').max(32, 'Reacción no válida.').refine(isEmoji, 'Reacción no válida.'), super: z.boolean().default(false) })
export const read = z.object({ id: messageId })
export const mute = z.object({ muted: z.boolean() })
export const search = z.object({ q: z.string().trim().min(2, 'Escribe al menos 2 letras.').max(100) })
export const history = z.object({
  before: z.coerce.number().int().positive().optional(),
  /** Everything from this message on, to jump to a search result. */
  since: z.coerce.number().int().positive().optional(),
})
/** The soundboard's fixed sounds: files from `npm run sounds`, or made by `src/soundboard.ts`. */
export const BOARD = {
  quack: { name: 'Pato', emoji: '🦆' }, airhorn: { name: 'Bocina', emoji: '📢' },
  tada: { name: 'Celebración', emoji: '🎉' }, clap: { name: 'Aplausos', emoji: '👏' },
  drum: { name: 'Remate', emoji: '🥁' }, sad: { name: 'Trompeta', emoji: '🎺' },
  crickets: { name: 'Grillos', emoji: '🦗' }, wrong: { name: 'Error', emoji: '❌' },
  bell: { name: 'Campana', emoji: '🔔' }, laser: { name: 'Láser', emoji: '⚡' },
}
export type BoardId = keyof typeof BOARD
export const MAX_SOUND_KB = 512
export const MAX_SOUND_SECONDS = 5
export const newSound = z.object({
  name: z.string().trim().min(1, 'El nombre debe tener entre 1 y 24 caracteres.').max(24, 'El nombre debe tener entre 1 y 24 caracteres.'),
  emoji: z.string().trim().max(16, 'Pon un solo emoji.')
    .regex(/^(?=.*[\p{Extended_Pictographic}\p{Regional_Indicator}])[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u, 'Pon un emoji.'),
})
export const playSound = z.object({ id, sound: z.union([z.enum(Object.keys(BOARD) as BoardId[]), id], 'Sonido no válido.') })
export const upload = z.object({ name: z.string().default('archivo') })
export const byId = z.object({ id })
export const transcriptParams = z.object({ id, transcript: id })
export const byMessage = z.object({ id: z.coerce.number('Identificador no válido.').int().positive() })

/** Limits of each channel's whiteboard. Deleted elements don't count. */
export const MAX_BOARD_ELEMENTS = 5000
export const MAX_BOARD_MB = 10
export const MAX_BOARD_IMAGES = 200
export const MAX_BOARD_IMAGE_MB = 8
/** What fits in one request, in elements and in characters. */
export const BOARD_BATCH = 500
export const BOARD_BATCH_CHARS = 1_000_000
/** Embedded websites are left out: they would load on everyone's screen. */
export const BOARD_TYPES = ['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'image', 'frame'] as const
const boardId = z.string().regex(/^[\w-]{1,64}$/, 'Identificador no válido.')
const coordinate = z.number().min(-1e7).max(1e7)
const counter = z.int().min(0).max(2 ** 31)
/** Excalidraw's own format: only what the server uses is checked, and each browser repairs the rest before drawing it. */
export const boardElement = z.looseObject({
  id: boardId, type: z.enum(BOARD_TYPES, 'La pizarra no admite ese elemento.'), version: counter, versionNonce: counter, isDeleted: z.boolean(),
  x: coordinate, y: coordinate, width: coordinate, height: coordinate, fileId: boardId.nullish(),
})
export const boardChanges = z.object({ elements: z.array(boardElement).min(1).max(BOARD_BATCH) })
export const boardImage = z.object({ id, image: boardId })
export type BoardElement = z.infer<typeof boardElement>
export interface Board { elements: BoardElement[]; images: string[] }
/** Two people changed the same element: the newest version stays and, between equals, the lowest number. The same rule as Excalidraw. */
export const replaces = (next: { version: number; versionNonce: number }, old: { version: number; versionNonce: number }) =>
  next.version > old.version || (next.version === old.version && next.versionNonce < old.versionNonce)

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

export const clientEvent = z.discriminatedUnion('t', [
  /** Which room you are in, and whether your microphone and your sound are off there. */
  z.object({ t: z.literal('voice'), channelId: id.nullable(), muted: z.boolean().default(false), deaf: z.boolean().default(false), camera: z.boolean().default(false) }),
  /** Which whiteboard you have open. The answer is `board-open`: from then on you get its changes. */
  z.object({ t: z.literal('board'), channelId: id.nullable() }),
  /** Where your pointer is on it. */
  z.object({ t: z.literal('pointer'), x: coordinate, y: coordinate, laser: z.boolean(), down: z.boolean() }),
  /** Whether the page is on screen. If it is, it shows its own notices. */
  z.object({ t: z.literal('visible'), visible: z.boolean() }),
  /** You are writing in that conversation, or you have stopped. */
  z.object({ t: z.literal('typing'), channelId: id, typing: z.boolean() }),
])

export type ChannelType = z.infer<typeof channelType>
export type ClientEvent = z.input<typeof clientEvent>
export interface User { id: string; name: string; admin: number }
/** `avatar` counts photo changes and `banner` is when it was uploaded; 0 is no image. `color` and `accent` are both set or both null. */
export interface Member extends User { positions: Record<string, string>; roles: string[]; status: string; availability: Availability; avatar: number; banner: number; color: string | null; accent: string | null; lettering: Lettering; frame: Frame; twoStep: number }
export interface LogEntry { id: number; actor: string; action: string; target: string; created: number }
export interface Role { id: string; name: string }
/** A role inside a team, such as "Team Leader". With `manages`, it runs that team's members, rooms and private channels. */
export interface Position { id: string; name: string; manages: number }
export interface Category { id: string; name: string }
/** `people` are the others, oldest first; `owner` is the oldest of all, who sets the limit. `max` 0 is no limit. */
export interface Group { title: string; people: string[]; owner: string; max: number }
export interface Channel {
  id: string; name: string; type: ChannelType; categoryId: string | null
  private: number; temporary: number; maxPeople: number; maxScreens: number
  /** A private conversation: between two people, where `name` and `peer` are the other one, or of a `group`. */
  direct: number; peer?: string
  /** Several people; `name` is `title`, or their names if it has none. */
  group?: Group
  /** Teams that can see a private channel. Only sent to those who can edit it. */
  roles?: string[]
  /** Whether you can edit and moderate it. */
  manage?: boolean
}
/** `supers`: which of its `users` made it a super reaction. */
export interface Reaction { emoji: string; users: string[]; supers: string[] }
export interface Attached { id: string; name: string; mime: string; size: number }
export interface Message {
  id: number; channelId: string; userId: string; author: string; text: string; created: number
  /** In the order they were attached. */
  files: Attached[]
  edited: number | null
  /** The quoted message; `replyAuthor` is null if it was deleted. */
  replyTo: number | null; replyAuthor: string | null; replyText: string | null
  reactions: Reaction[]
  mentions: string[]
  /** When it was pinned, and the name of who did it. */
  pinned: number | null; pinnedBy: string | null
  /** Who wrote it first, if it was forwarded. Never where it came from: that channel may be private. */
  forwardedFrom: string | null
}
/** A sound someone added to the soundboard. */
export interface BoardSound { id: string; name: string; emoji: string; userId: string }
export interface Unread { count: number; mentions: number }
export type SearchResult = Message
/** How the server looks for everyone. */
export const THEMES = {
  classic: 'Clásico', trasnoche: 'Trasnoche', orbita: 'Órbita', abisal: 'Abisal', cordillera: 'Cordillera', cancha: 'Cancha',
  modern: 'Dark Modern', onedark: 'One Dark', dracula: 'Dracula', monokai: 'Monokai', nightowl: 'Night Owl', solarized: 'Solarized',
}
export type Theme = keyof typeof THEMES
export const serverUpdate = named.extend({ photo: z.base64('Imagen no válida.').nullable().optional(),
  theme: z.enum(Object.keys(THEMES) as Theme[], 'Tema no válido.').optional() })
export interface ServerProfile { name: string; avatar: number; theme: Theme }
export interface Me { server: ServerProfile; user: User & { twoStep: number; email: string | null; google: boolean }; channels: Channel[]; categories: Category[]; roles: Role[]; positions: Position[]; members: Member[]; maxUpload: number; unread: Record<string, Unread>
  /** Channels this person silenced: no sound or notification from them. */
  muted: string[] }
/** `muted`, `deaf`, `cameras`, `topics` (each room's status) and `ages` (how long, in ms, each room has had people) only cover rooms you can see. */
export interface Presence { t: 'presence'; online: string[]; voice: Record<string, string>; muted: string[]; deaf: string[]; cameras: string[]; topics: Record<string, string>; ages: Record<string, number>; transcribing: Record<string, Transcribing> }
export type ServerEvent =
  | TranscriptEvent
  | SummaryEvent
  | Presence
  | { t: 'server'; server: ServerProfile }
  | { t: 'channels'; channels: Channel[]; categories: Category[] }
  | { t: 'members'; members: Member[] }
  | { t: 'roles'; roles: Role[] }
  | { t: 'positions'; positions: Position[] }
  | { t: 'message'; message: Message }
  /** Someone else is writing, or has stopped. */
  | { t: 'typing'; channelId: string; userId: string; typing: boolean }
  | { t: 'channel-muted'; channelId: string; muted: boolean }
  | { t: 'message-updated'; message: Message }
  | { t: 'message-deleted'; id: number; channelId: string }
  | { t: 'sounds'; sounds: BoardSound[] }
  /** Someone played a sound in the room you are in. */
  | { t: 'sound'; channelId: string; userId: string; id: string; emoji: string }
  | { t: 'board-open'; channelId: string }
  | { t: 'board'; channelId: string; elements: BoardElement[] }
  /** `key` tells apart two windows of the same person. */
  | { t: 'pointer'; channelId: string; key: string; userId: string; x: number; y: number; laser: boolean; down: boolean }
  | { t: 'pointer-gone'; channelId: string; key: string }
  /** What a moderator did to you in a call. */
  | { t: 'muted'; channelId: string }
  | { t: 'move'; from: string; channelId: string }
