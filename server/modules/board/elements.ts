import type { BoardElement } from '../../../shared/schema.ts'
import type { Db } from '../../core/db.ts'

/** What is on a whiteboard, from the bottom layer to the top one: Excalidraw draws them as they come. `index` is its own, and compares as plain text. */
export function elementsOf({ all }: Pick<Db, 'all'>, channelId: string, deleted = true) {
  const layer = (e: BoardElement) => (typeof e.index === 'string' ? e.index : '')
  const list = all<{ data: string }>(`SELECT data FROM board_elements WHERE channel_id = ? ${deleted ? '' : 'AND deleted = 0'} ORDER BY id`, channelId).map((e) => JSON.parse(e.data) as BoardElement)
  return list.sort((a, b) => (layer(a) < layer(b) ? -1 : layer(a) > layer(b) ? 1 : 0))
}
