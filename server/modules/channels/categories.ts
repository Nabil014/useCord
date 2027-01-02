import { randomUUID } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, json, admin } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'
import { nextPosition } from './positions.ts'

export function categoryRoutes(api: Router, ctx: Context) {
  const { db, one, run, nameOf, log, sendLayout } = ctx

  api.post('/categories', admin, json, (req, res) => {
    const { name } = parse(input.named, req.body)
    const id = randomUUID()
    run('INSERT INTO categories VALUES (?,?,?)', id, name, nextPosition(db, 'categories'))
    log(req, 'Creó una categoría', name)
    sendLayout()
    res.status(201).json({ id, name })
  })
  api.patch('/categories/:id', admin, json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    need(run('UPDATE categories SET name = ? WHERE id = ?', parse(input.named, req.body).name, id).changes, 404, 'Esa categoría ya no existe.')
    log(req, 'Renombró una categoría', nameOf('categories', id))
    sendLayout()
    res.json({ ok: true })
  })
  api.delete('/categories/:id', admin, (req, res) => {
    const { id } = parse(input.byId, req.params)
    log(req, 'Borró una categoría', nameOf('categories', id))
    run('DELETE FROM categories WHERE id = ?', id) // Its channels stay, without a category.
    sendLayout()
    res.json({ ok: true })
  })
  api.put('/layout', admin, json, (req, res) => {
    const { categories, channels } = parse(input.layout, req.body)
    for (const c of channels) need(!c.categoryId || one('SELECT 1 FROM categories WHERE id = ?', c.categoryId), 400, 'Esa categoría ya no existe.')
    categories.forEach((id, i) => run('UPDATE categories SET position = ? WHERE id = ?', i, id))
    channels.forEach((c, i) => run('UPDATE channels SET position = ?, category_id = ? WHERE id = ? AND direct = 0', i, c.categoryId, c.id))
    sendLayout()
    res.json({ ok: true })
  })
}
