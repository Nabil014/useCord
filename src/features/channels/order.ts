// The order of the channel list.
import type { Category, Channel } from '../../../shared/schema.ts'

export interface Layout { categories: string[]; channels: { id: string; categoryId: string | null }[] }

/** The whole order after putting one channel before another, or at the end of a category. */
export function moveChannel(categories: Category[], channels: Channel[], id: string, categoryId: string | null, before?: string): Layout {
  const rest = channels.filter((c) => c.id !== id).map((c) => ({ id: c.id, categoryId: c.categoryId }))
  const at = before ? rest.findIndex((c) => c.id === before) : rest.length
  rest.splice(at < 0 ? rest.length : at, 0, { id, categoryId })
  return { categories: categories.map((g) => g.id), channels: rest }
}

export function moveCategory(categories: Category[], channels: Channel[], id: string, before: string): Layout {
  const ids = categories.map((g) => g.id).filter((g) => g !== id)
  ids.splice(ids.indexOf(before), 0, id)
  return { categories: ids, channels: channels.map((c) => ({ id: c.id, categoryId: c.categoryId })) }
}
