// How a shared screen is sent, and the permission it needs.
import type { Room } from 'livekit-client'

export const M = 1_000_000

// `motion` keeps the frame rate and gives up sharpness when bandwidth runs short; `detail` is the reverse.
interface Quality { label: string; width: number; height: number; fps: number; rate: number; hint: 'detail' | 'motion' }
export const SCREEN = {
  low: { label: 'Ahorro de datos', width: 1280, height: 720, fps: 30, rate: 2 * M, hint: 'detail' },
  hd: { label: 'Normal', width: 1920, height: 1080, fps: 30, rate: 5 * M, hint: 'detail' },
  game: { label: 'Juegos y video', width: 1920, height: 1080, fps: 60, rate: 9 * M, hint: 'motion' },
  text: { label: 'Texto y código', width: 2560, height: 1440, fps: 15, rate: 5 * M, hint: 'detail' },
  max: { label: 'Máxima', width: 2560, height: 1440, fps: 60, rate: 15 * M, hint: 'motion' },
} satisfies Record<string, Quality>
export type Preset = keyof typeof SCREEN
export const isPreset = (id: string): id is Preset => Object.hasOwn(SCREEN, id)

const SCREEN_PERMISSION = 3 // LiveKit's protocol number for a shared screen.
/** The server's permission reaches the room a moment after its answer reaches us. */
export async function screenAllowed(room: Room) {
  for (let i = 0; i < 100; i++) {
    if (room.localParticipant.permissions?.canPublishSources.includes(SCREEN_PERMISSION)) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('El servidor no dio permiso a tiempo.')
}
