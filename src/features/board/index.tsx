import { lazy } from 'react'

/** Heavy, so it is only downloaded when someone opens a whiteboard. Its fonts come from this server too. */
export const Board = lazy(() => {
  Object.assign(window, { EXCALIDRAW_ASSET_PATH: '/excalidraw/' })
  return import('./Board.tsx').catch(() => ({ default: () => <p className="empty" role="alert">No se pudo abrir la pizarra. Recarga la página.</p> }))
})
