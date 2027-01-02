// What happens in a call, and its soundboard.
import { z } from 'zod'
import { id } from './common.ts'

/** The line under a voice room's name; empty removes it. */
export const roomStatus = z.object({ status: z.string().trim().max(60, 'El estado de la sala admite hasta 60 caracteres.') })
export const move = z.object({ to: id })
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
export const transcriptParams = z.object({ id, transcript: id })
/** A sound someone added to the soundboard. */
export interface BoardSound { id: string; name: string; emoji: string; userId: string }
