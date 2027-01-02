import { lazy } from 'react'
import { Empty } from '../../ui/Text.tsx'

/** Heavy, so it is only downloaded when someone opens a whiteboard. Its fonts come from this server too. */
export const Board = lazy(() => {
  Object.assign(window, { EXCALIDRAW_ASSET_PATH: '/excalidraw/' })
  return import('./Board.tsx').catch(() => ({ default: () => <Empty role="alert">No se pudo abrir la pizarra. Recarga la página.</Empty> }))
})
