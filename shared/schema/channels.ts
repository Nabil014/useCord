// Channels, private groups and what each person keeps about them.
import { z } from 'zod'
import { id, title, messageId } from './common.ts'
import { roleIds } from './team.ts'

export const channelType = z.enum(['text', 'voice'], 'Tipo de canal no válido.')
/** Who writes: everyone who sees it, only who manages it, or the same but everyone is told and confirms each message. */
export const CHANNEL_MODES = { open: 'Todos', readonly: 'Solo quien lo administra', announce: 'Comunicados' }
export type ChannelMode = keyof typeof CHANNEL_MODES
const mode = z.enum(Object.keys(CHANNEL_MODES) as ChannelMode[], 'Modo no válido.')
const purpose = z.string().trim().max(200, 'La descripción admite hasta 200 caracteres.')
const maxPeople = z.int().min(2, 'El límite de personas va de 2 a 100.').max(100, 'El límite de personas va de 2 a 100.')
const maxScreens = z.int().min(0, 'El límite de pantallas va de 0 a 10.').max(10, 'El límite de pantallas va de 0 a 10.')
export const newChannel = z.object({
  name: title,
  type: channelType,
  categoryId: id.nullable().default(null),
  private: z.boolean().default(false),
  roles: roleIds.default([]),
  temporary: z.boolean().default(false),
  purpose: purpose.default(''), mode: mode.default('open'),
})
export const channelChanges = z.object({
  name: title, private: z.boolean(), roles: roleIds, maxPeople, maxScreens, purpose, mode,
}).partial()
// A private group. An empty name shows who is in it instead.
const groupName = z.string().trim().max(40, 'El nombre admite hasta 40 caracteres.')
const groupMax = z.int().min(0, 'Límite no válido.').max(10_000, 'Límite no válido.')
const groupPeople = z.array(id).max(1000).refine((ids) => new Set(ids).size === ids.length, 'Persona repetida.')
export const newGroup = z.object({ name: groupName.default(''), people: groupPeople, max: groupMax.default(0) })
export const groupChanges = z.object({ name: groupName, max: groupMax }).partial()
export const addPeople = z.object({ people: groupPeople.refine((ids) => ids.length, 'Elige a alguien.') })
export const layout = z.object({
  categories: z.array(id).max(100),
  channels: z.array(z.object({ id, categoryId: id.nullable() })).max(500),
})
/** Calling everyone in a channel. `urgent` also rings for who is concentrating. */
export const callAll = z.object({ reason: z.string('Escribe el motivo.').trim().min(1, 'Escribe el motivo.').max(200, 'El motivo admite hasta 200 caracteres.'), urgent: z.boolean().default(false) })
export const read = z.object({ id: messageId })
export const mute = z.object({ muted: z.boolean() })
export type ChannelType = z.infer<typeof channelType>
export interface Category { id: string; name: string }
/** `people` are the others, oldest first; `owner` is the oldest of all, who sets the limit. `max` 0 is no limit. */
export interface Group { title: string; people: string[]; owner: string; max: number }
export interface Channel {
  id: string; name: string; type: ChannelType; categoryId: string | null
  /** What it is for, if it was written. */
  purpose: string; mode: ChannelMode
  private: number; temporary: number; maxPeople: number; maxScreens: number
  /** A private conversation: between two people, where `name` and `peer` are the other one, or of a `group`. */
  direct: number; peer?: string
  /** Several people; `name` is `title`, or their names if it has none. */
  group?: Group
  /** Teams that can see a private channel. Only sent to those who can edit it. */
  roles?: string[]
  /** Whether you can edit and moderate it. */
  manage?: boolean
  /** You were let in to talk: you hear it, but its chat and its whiteboard aren't yours to see. */
  guest?: boolean
}
export interface Unread { count: number; mentions: number }
