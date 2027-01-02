import type { Db } from '../../core/db.ts'

/** Last in the list. */
export const nextPosition = ({ one }: Db, table: 'channels' | 'categories') => one<{ n: number }>(`SELECT coalesce(max(position), -1) + 1 n FROM ${table}`)!.n
