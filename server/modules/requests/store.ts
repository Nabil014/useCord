import type { HelpRequest, Task } from '../../../shared/schema.ts'
import { RECENT_MS } from '../../../shared/schema.ts'
import type { Db } from '../../core/db.ts'

const REQUEST = `SELECT r.id, r.kind, r.from_id "from", f.name fromName, r.to_id "to", t.name toName, r.text, r.link, r.status, r.created, r.updated, r.later
  FROM requests r JOIN users f ON f.id = r.from_id JOIN users t ON t.id = r.to_id`
const TASK = `SELECT t.id, t.user_id userId, t.text, t.due, t.created, t.done, CASE WHEN t.created_by = t.user_id THEN NULL ELSE t.created_by END "by",
  CASE WHEN t.created_by = t.user_id THEN NULL ELSE u.name END byName FROM tasks t JOIN users u ON u.id = t.created_by`

/** What people need from each other and what each one has to do. Both are only for the people in them. */
export function createWork({ all, one }: Db) {
  const withReplies = (list: HelpRequest[]) => list.map((r) => ({ ...r,
    replies: all<HelpRequest['replies'][number]>('SELECT user_id userId, text, created FROM request_replies WHERE request_id = ? ORDER BY id', r.id) }))
  const requestFor = (userId: string, id: string) =>
    withReplies(all<HelpRequest>(`${REQUEST} WHERE r.id = ? AND ? IN (r.from_id, r.to_id)`, id, userId))[0]
  const requestsOf = (userId: string) => withReplies(all<HelpRequest>(
    `${REQUEST} WHERE ? IN (r.from_id, r.to_id) AND (r.status != 'done' OR r.updated > ?) ORDER BY r.created`, userId, Date.now() - RECENT_MS))
  const taskById = (id: string) => one<Task>(`${TASK} WHERE t.id = ?`, id)
  const tasksOf = (userId: string) => all<Task>(
    `${TASK} WHERE t.user_id = ? AND (t.done IS NULL OR t.done > ?) ORDER BY t.due IS NULL, t.due, t.created`, userId, Date.now() - RECENT_MS)
  return { requestFor, requestsOf, taskById, tasksOf }
}
