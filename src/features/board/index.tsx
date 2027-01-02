import { lazy, Suspense } from 'react'
import type { BoardElement } from '../../../shared/schema.ts'
import { Empty, Hint } from '../../ui/Text.tsx'

const fonts = () => Object.assign(window, { EXCALIDRAW_ASSET_PATH: '/excalidraw/' })

/** Heavy, so it is only downloaded when someone opens a whiteboard. Its fonts come from this server too. */
export const Board = lazy(() => {
  fonts()
  return import('./Board.tsx').catch(() => ({ default: () => <Empty role="alert">No se pudo abrir la pizarra. Recarga la página.</Empty> }))
})
const Picture = lazy(() => {
  fonts()
  return import('./Picture.tsx').catch(() => ({ default: () => <Hint>No se pudo abrir la pizarra. Recarga la página.</Hint> }))
})
/** What was left on a whiteboard, as a picture. */
export const BoardPicture = ({ channelId, elements }: { channelId: string; elements: unknown[] }) =>
  <Suspense fallback={<Hint role="status">Cargando la pizarra…</Hint>}><Picture channelId={channelId} elements={elements as BoardElement[]} /></Suspense>
