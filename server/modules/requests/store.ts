import { randomUUID } from 'node:crypto'
import type { HelpRequest, RequestKind, Task } from '../../../shared/schema.ts'
import { LATER_MS, MAX_OPEN_REQUESTS, MAX_OPEN_TASKS, RECENT_MS } from '../../../shared/schema.ts'
import { need } from '../../core/http.ts'
import type { Db } from '../../core/db.ts'

const REQUEST = `SELECT r.id, r.kind, r.from_id "from", f.name fromName, r.to_id "to", t.name toName, r.text, r.link, r.status, r.created, r.updated, r.later, r.called
  FROM requests r JOIN users f ON f.id = r.from_id JOIN users t ON t.id = r.to_id`
const TASK = `SELECT t.id, t.user_id userId, t.text, t.due, t.created, t.done, CASE WHEN t.created_by = t.user_id THEN NULL ELSE t.created_by END "by",
  CASE WHEN t.created_by = t.user_id THEN NULL ELSE u.name END byName FROM tasks t JOIN users u ON u.id = t.created_by`

/** What people need from each other and what each one has to do. Both are only for the people in them. */
export function createWork({ all, one, run }: Db) {
  const withReplies = (list: HelpRequest[]) => list.map((r) => ({ ...r,
    replies: all<HelpRequest['replies'][number]>('SELECT user_id userId, text, created FROM request_replies WHERE request_id = ? ORDER BY id', r.id) }))
  const requestFor = (userId: string, id: string) =>
    withReplies(all<HelpRequest>(`${REQUEST} WHERE r.id = ? AND ? IN (r.from_id, r.to_id)`, id, userId))[0]
  const requestsOf = (userId: string) => withReplies(all<HelpRequest>(
    `${REQUEST} WHERE ? IN (r.from_id, r.to_id) AND (r.status != 'done' OR r.updated > ?) ORDER BY r.created`, userId, Date.now() - RECENT_MS))
  const taskById = (id: string) => one<Task>(`${TASK} WHERE t.id = ?`, id)
  const tasksOf = (userId: string) => all<Task>(
    `${TASK} WHERE t.user_id = ? AND (t.done IS NULL OR t.done > ?) ORDER BY t.due IS NULL, t.due, t.created`, userId, Date.now() - RECENT_MS)
  const createTask = (from: string, { to, text, due = null }: { to: string; text: string; due?: string | null }) => {
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', to), 404, 'Esa persona ya no está.')
    const { n } = one<{ n: number }>('SELECT count(*) n FROM tasks WHERE user_id = ? AND done IS NULL', to)!
    need(n < MAX_OPEN_TASKS, 409, `Solo caben ${MAX_OPEN_TASKS} pendientes. Termina alguno antes.`)
    const id = randomUUID()
    run('INSERT INTO tasks (id, user_id, created_by, text, due, created) VALUES (?,?,?,?,?,?)', id, to, from, text, due, Date.now())
    return id
  }
  const createRequest = (from: string, { kind, to, text, link = null, later = false }: { kind: RequestKind; to: string; text: string; link?: string | null; later?: boolean }) => {
    const { n } = one<{ n: number }>("SELECT count(*) n FROM requests WHERE from_id = ? AND status != 'done'", from)!
    need(n < MAX_OPEN_REQUESTS, 409, `Solo puedes tener ${MAX_OPEN_REQUESTS} pedidos abiertos. Cierra alguno antes.`)
    const id = randomUUID(), now = Date.now()
    run(`INSERT INTO requests (id, kind, from_id, to_id, text, link, status, created, updated, later) VALUES (?,?,?,?,?,?,'waiting',?,?,?)`,
      id, kind, from, to, text, link, now, now, later ? now + LATER_MS : null)
    return id
  }
  return { createRequest, createTask, requestFor, requestsOf, taskById, tasksOf }
}
export type Work = ReturnType<typeof createWork>
