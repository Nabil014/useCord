// What each person has left to do. Only they see it, and whoever wrote it down for them can change it.
import type { Request, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Context } from '../../core/context.ts'
import { json, need, parse } from '../../core/http.ts'

export function taskRoutes(api: Router, ctx: Context) {
  const { run, tell, notifyPerson, teamChanged, taskById, createTask } = ctx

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
    const id = createTask(req.user.id, { to, text, due })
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
