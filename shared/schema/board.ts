// The whiteboards.
import { z } from 'zod'
import { id, coordinate } from './common.ts'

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
