// Pieces that several subjects use.
import { z } from 'zod'

export const id = z.uuid('Identificador no válido.')
export const name = z.string().trim().regex(/^[\p{L}\p{N}_. -]{2,32}$/u, 'El nombre debe tener entre 2 y 32 letras o números.')
export const password = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(200, 'La contraseña es demasiado larga.')
export const email = z.string('Falta el correo electrónico.').trim().toLowerCase().max(254).pipe(z.email('Correo electrónico no válido.'))
export const title = z.string().trim().min(1, 'El nombre debe tener entre 1 y 40 caracteres.').max(40, 'El nombre debe tener entre 1 y 40 caracteres.')
export const named = z.object({ name: title })
export const messageId = z.int().positive()
export const participant = z.object({ id, user: id })
export const byId = z.object({ id })
export const coordinate = z.number().min(-1e7).max(1e7)
export interface User { id: string; name: string; admin: number }
