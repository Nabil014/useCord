// The server, its people and what each one is in a team.
import { z } from 'zod'
import type { Availability, Lettering, Frame } from './account.ts'
import { id, title, named, type User } from './common.ts'

export const logPage = z.object({ before: z.coerce.number().int().positive().optional() })
export const newInvite = z.object({ uses: z.int().min(1).max(100).default(1) }).default({ uses: 1 })
/** What opening an invitation tells. `first`: it is for who opens the office. */
export interface Invitation { server: string; by: string | null; first: boolean }
/** The office when it opens: its name and its teams, each with a room. */
export const office = z.object({ name: title, teams: z.array(title).max(20, 'Hasta 20 equipos de una vez.').default([]) })
export const roleIds = z.array(id).max(50)
/** `positions`: the role inside each team. Teams left out keep the one they had. */
export const memberRoles = z.object({ roles: roleIds, positions: z.record(id, id.nullable()).optional() })
export const newPosition = z.object({ name: title, manages: z.boolean().default(false) })
export const positionChanges = z.object({ name: title, manages: z.boolean() }).partial()
/** `focus` is until when they asked not to be interrupted, if they did. `avatar` counts photo changes and `banner` is when it was uploaded; 0 is no image. `color` and `accent` are both set or both null. */
export interface Member extends User { positions: Record<string, string>; roles: string[]; status: string; availability: Availability; focus: number | null; avatar: number; banner: number; color: string | null; accent: string | null; lettering: Lettering; frame: Frame; twoStep: number }
export interface LogEntry { id: number; actor: string; action: string; target: string; created: number }
export interface Role { id: string; name: string }
/** A role inside a team, such as "Team Leader". With `manages`, it runs that team's members, rooms and private channels. */
export interface Position { id: string; name: string; manages: number }
/** How the server looks for everyone. */
export const THEMES = {
  oficina: 'Oficina',
  classic: 'Clásico', trasnoche: 'Trasnoche', orbita: 'Órbita', abisal: 'Abisal', cordillera: 'Cordillera', cancha: 'Cancha',
  modern: 'Dark Modern', onedark: 'One Dark', dracula: 'Dracula', monokai: 'Monokai', nightowl: 'Night Owl', solarized: 'Solarized',
}
export type Theme = keyof typeof THEMES
export const serverUpdate = named.extend({ photo: z.base64('Imagen no válida.').nullable().optional(),
  theme: z.enum(Object.keys(THEMES) as Theme[], 'Tema no válido.').optional() })
export interface ServerProfile { name: string; avatar: number; theme: Theme }
