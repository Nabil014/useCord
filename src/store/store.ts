// What the whole app shares: the team's data, what is on screen and the call you are in.
// The data comes from the server; `actions.ts` changes the rest. Components read only what they need.
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { Category, Channel, HelpRequest, Me, Member, Message, Position, Presence, Report, Role, ServerProfile, TalkHow, Task, TemplateId, Theme, Unread } from '../../shared/schema.ts'
import type { Live } from '../lib/events.ts'
import { channelIn, DECISIONS, MESSAGES, PEOPLE, TEAM } from '../lib/address.ts'
import { narrow } from '../lib/screen.ts'

/** What the page is about: your day, how the team's is going, who can talk, what was decided, its channels and rooms, or your private messages. */
export type View = 'day' | 'crew' | 'people' | 'decisions' | 'team' | 'direct'

/** Something that rings besides a private call. `room` is where it would take you, and `place` its name. */
export interface Ring { id: string; kind: 'all' | 'invite' | 'knock'; from: { id: string; name: string }; reason: string; room: string; place: string; urgent?: boolean; request?: string }
/** What you went to talk about, with whom and where. `met`: they were there too. `back`: the room you left for it. */
export interface Talk { request: string; to: string; name: string; how: TalkHow; room: string | null; met: boolean; back: string | null }

/** The dialog that is open. */
export type Editing =
  | { kind: 'server' }
  | { kind: 'channel'; channel?: Channel; categoryId: string | null; type?: Channel['type'] }
  | { kind: 'category'; category?: Category }
  | { kind: 'profile' }
  | { kind: 'style' }
  | { kind: 'person'; id: string }
  | { kind: 'topic'; channel: Channel }
  | { kind: 'teams' }
  | { kind: 'new-group' }
  | { kind: 'group'; id: string }
  | { kind: 'add-people'; id: string }
  | { kind: 'account' }
  | { kind: 'log' }
  | { kind: 'call-all'; channel: Channel }
  | { kind: 'ask'; to?: string }
  | { kind: 'talk'; to: string; request: HelpRequest | undefined }
  | { kind: 'task'; task?: Task }
  | { kind: 'meeting'; id: string }
  | { kind: 'template'; channel: Channel }
  | { kind: 'report'; report?: Report | undefined }
  | { kind: 'member'; member: Member }

export interface AppState {
  account: Me['user']
  /** You, as the others see you, until your own entry arrives among the members. */
  newcomer: Member
  maxUpload: number
  server: ServerProfile
  /** The theme being tried on in «Editar servidor». */
  trial: Theme | undefined
  channels: Channel[]; categories: Category[]; roles: Role[]; positions: Position[]; members: Member[]
  unread: Record<string, Unread>
  /** Channels you silenced. */
  muted: string[]
  /** What you asked others for, and they you. */
  requests: HelpRequest[]
  tasks: Task[]
  /** Announcements you haven't confirmed. */
  announcements: Message[]
  /** What rings for you, the first one on screen. */
  rings: Ring[]
  talk: Talk | null
  presence: Omit<Presence, 't'>
  /** When each room got its first person, on this computer's clock. */
  since: Record<string, number>
  connected: boolean

  view: View
  /** The channel on screen. */
  current: string | undefined
  /** The message to jump to. */
  focus: { channel: string; message: number } | null
  /** The voice room whose chat is open, and the channel whose whiteboard is. */
  roomChat: string | null; drawing: string | null
  /** Whether the member list is open. A call needs the room, so there it starts closed. */
  people: { text: boolean; voice: boolean }
  /** On a phone, the channel list is open. */
  menu: boolean
  searching: boolean
  editing: Editing | null
  notice: string
  invite: string | null

  callId: string | null
  /** How you will enter the next call. */
  entry: { muted: boolean; deaf: boolean }
  /** You came into a room with people: your microphone starts off. */
  hush: boolean
  /** What to do as soon as you are in the next call: write it down and, if there is one, follow a template. */
  begin: { template: TemplateId | null } | null
  /** Goes up each time you want to be heard: it turns your microphone on. */
  speak: number
  /** Your microphone, sound and camera in that call, for everyone's channel list. */
  media: { muted: boolean; deaf: boolean; camera: boolean }
  /** What your call knows about each person in it. */
  talking: Record<string, Live>
  /** Where the call puts its controls in the sidebar: the panel, and the microphone and sound beside your name. */
  panelSlot: HTMLElement | null; voiceSlot: HTMLElement | null
  /** The chat whose transcript you just ended, until its message arrives. */
  preparing: string | null
  /** Private calls you chose not to answer. */
  ignored: string[]
}

/** The chat that a notice opened (`/?canal=…`, from `public/sw.js`), or the one in the address. */
const linked = (channels: Channel[]) => {
  const url = new URL(location.href), id = url.searchParams.get('canal') ?? channelIn(url.pathname)
  return channels.find((c) => c.id === id)
}

/** What the server tells when you enter, and again when the connection comes back. */
const teamData = ({ server, channels, categories, roles, positions, members, unread, muted, requests, tasks, announcements }: Me) =>
  ({ server, channels, categories, roles, positions, members, unread, muted, requests, tasks, announcements })

const fresh = (me: Me): AppState => {
  const first = linked(me.channels)
  return {
  ...teamData(me),
  account: me.user,
  newcomer: { ...me.user, roles: [], positions: {}, status: '', availability: 'available', focus: null, avatar: 0, banner: 0, color: null, accent: null, lettering: 'normal', frame: 'none' },
  maxUpload: me.maxUpload,
  trial: undefined,
  presence: { online: [], voice: {}, muted: [], deaf: [], cameras: [], topics: {}, ages: {}, transcribing: {}, busy: {} },
  since: {},
  connected: false,
  view: first?.direct || (!first && location.pathname === MESSAGES) ? 'direct' : first ? 'team' : location.pathname === TEAM ? 'crew' : location.pathname === PEOPLE ? 'people' : location.pathname === DECISIONS ? 'decisions' : 'day',
  current: first?.id ?? me.channels.find((c) => c.type === 'text' && !c.direct)?.id,
  focus: null,
  roomChat: first?.id ?? null,
  drawing: null,
  people: { text: !narrow(), voice: false },
  menu: false,
  searching: false,
  editing: null,
  notice: '',
  invite: null,
  callId: null,
  entry: { muted: false, deaf: false },
  hush: false,
  begin: null,
  speak: 0,
  media: { muted: false, deaf: false, camera: false },
  talking: {},
  panelSlot: null, voiceSlot: null,
  preparing: null,
  ignored: [],
  rings: [],
  talk: null,
  }
}

/** Empty until `startSession`: nothing that reads it is on screen before. */
export const useApp = create<AppState>()(() => ({}) as AppState)
export const get = useApp.getState
export const set = useApp.setState
/** Some of the shared state, by name: `usePick('channels', 'unread')`. */
export const usePick = <K extends keyof AppState>(...keys: K[]) =>
  useApp(useShallow((s) => Object.fromEntries(keys.map((k) => [k, s[k]])) as Pick<AppState, K>))

/** Someone signed in: everything starts over, with nothing left from whoever was before. */
export const startSession = (me: Me) => set(fresh(me), true)
export { teamData }
