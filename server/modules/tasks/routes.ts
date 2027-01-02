// What each person has left to do. Only they see it, and whoever wrote it down for them can change it.
import { randomUUID } from 'node:crypto'
import type { Request, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Context } from '../../core/context.ts'
import { json, need, parse } from '../../core/http.ts'

export function taskRoutes(api: Router, ctx: Context) {
  const { one, run, tell, notifyPerson, teamChanged, taskById } = ctx

  const share = (id: string) => {
    const task = taskById(id)!
    tell(task.userId, { t: 'task', task })
    teamChanged()
    return task
  }
  const mine = (req: Request) => {
    const task = taskById(parse(input.byId, req.params).id)
    need(task && [task.userId, task.by].includes(req.user.id), 404, 'Ese pendiente ya no existe.')
    return task
  }
  api.post('/tasks', json, (req, res) => {
    const { text, due, to = req.user.id } = parse(input.newTask, req.body)
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', to), 404, 'Esa persona ya no está.')
    const { n } = one<{ n: number }>('SELECT count(*) n FROM tasks WHERE user_id = ? AND done IS NULL', to)!
    need(n < input.MAX_OPEN_TASKS, 409, `Solo caben ${input.MAX_OPEN_TASKS} pendientes. Termina alguno antes.`)
    const id = randomUUID()
    run('INSERT INTO tasks (id, user_id, created_by, text, due, created) VALUES (?,?,?,?,?,?)', id, to, req.user.id, text, due, Date.now())
    if (to !== req.user.id) notifyPerson(to, { title: `${req.user.name} te dejó un pendiente`, body: text, tag: id, path: '/' })
    res.status(201).json(share(id))
  })
  api.patch('/tasks/:id', json, (req, res) => {
    const task = mine(req), { text = task.text, due = task.due, done } = parse(input.taskChanges, req.body)
    run('UPDATE tasks SET text = ?, due = ?, done = ? WHERE id = ?', text, due, done === undefined ? task.done : done ? task.done ?? Date.now() : null, task.id)
    res.json(share(task.id))
  })
  api.delete('/tasks/:id', (req, res) => {
    const task = mine(req)
    run('DELETE FROM tasks WHERE id = ?', task.id)
    tell(task.userId, { t: 'task-deleted', id: task.id })
    teamChanged()
    res.json({ ok: true })
  })
}
