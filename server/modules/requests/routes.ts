// What someone needs from another person: a review, an answer or getting unblocked. Only the two of them see it.
import { randomUUID } from 'node:crypto'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { HelpRequest, RequestStatus } from '../../../shared/schema.ts'
import type { Context } from '../../core/context.ts'
import { json, need, parse } from '../../core/http.ts'

const ASKS = { review: 'te pide una revisión', question: 'tiene una duda', blocker: 'está bloqueado' } as const
const NEWS: Partial<Record<RequestStatus, string>> = { reviewing: 'ya está revisando', approved: 'lo aprobó', changes: 'pide cambios', done: 'lo dio por resuelto' }

export function requestRoutes(api: Router, ctx: Context) {
  const { one, run, together, tell, notifyPerson, teamChanged, requestFor } = ctx

  const share = (userId: string, id: string) => {
    const request = requestFor(userId, id)!
    for (const person of [request.from, request.to]) tell(person, { t: 'request', request })
    teamChanged()
    return request
  }
  const warn = (by: { id: string; name: string }, r: HelpRequest, news: string, body = r.text) =>
    notifyPerson(by.id === r.from ? r.to : r.from, { title: `${by.name} ${news}`, body, tag: r.id, path: '/' }, r.kind === 'blocker' && by.id === r.from)

  api.post('/requests', json, (req, res) => {
    const { kind, to, text, link } = parse(input.newRequest, req.body)
    need(to !== req.user.id, 400, 'Elige a otra persona.')
    need(one('SELECT 1 FROM users WHERE id = ? AND disabled = 0', to), 404, 'Esa persona ya no está.')
    const { n } = one<{ n: number }>("SELECT count(*) n FROM requests WHERE from_id = ? AND status != 'done'", req.user.id)!
    need(n < input.MAX_OPEN_REQUESTS, 409, `Solo puedes tener ${input.MAX_OPEN_REQUESTS} pedidos abiertos. Cierra alguno antes.`)
    const id = randomUUID(), now = Date.now()
    run(`INSERT INTO requests (id, kind, from_id, to_id, text, link, status, created, updated) VALUES (?,?,?,?,?,?,'waiting',?,?)`,
      id, kind, req.user.id, to, text, link, now, now)
    const request = share(req.user.id, id)
    warn(req.user, request, ASKS[kind])
    res.status(201).json(request)
  })

  api.post('/requests/:id', json, (req, res) => {
    const { id } = parse(input.byId, req.params)
    const r = requestFor(req.user.id, id)
    need(r, 404, 'Ese pedido ya no existe.')
    const act = parse(input.requestAction, req.body), asked = r.to === req.user.id
    need(r.status !== 'done', 409, 'Ese pedido ya está resuelto.')
    if (act.action !== 'reply' && act.action !== 'resolve') need(asked, 403, 'Solo puede hacerlo la persona a la que se lo pidieron.')
    if (act.action === 'start' || act.action === 'approve' || act.action === 'changes') need(r.kind === 'review', 400, 'Ese pedido no es una revisión.')
    if (act.action === 'later') need(input.turnOf(r) === req.user.id, 409, 'Ese pedido ya tiene respuesta.')
    const status: RequestStatus = { reply: asked ? 'answered' : 'waiting', start: 'reviewing', approve: 'approved', changes: 'changes', later: r.status, resolve: 'done' }[act.action] as RequestStatus
    const now = Date.now()
    together(() => {
      if ('text' in act) run('INSERT INTO request_replies (request_id, user_id, text, created) VALUES (?,?,?,?)', id, req.user.id, act.text, now)
      run('UPDATE requests SET status = ?, later = ?, updated = ? WHERE id = ?', status, act.action === 'later' ? now + input.LATER_MS : null, now, id)
    })
    const request = share(req.user.id, id)
    warn(req.user, request, act.action === 'reply' ? 'te respondió' : act.action === 'later' ? 'lo mira en 15 minutos' : NEWS[status]!, 'text' in act ? act.text : r.text)
    res.json(request)
  })
}

/** Reminds both of what they put off, and whoever was concentrating that the hour is over. Returns how to stop it. */
export function startReminders({ options, all, run, requestFor, tell, notifyPerson, membersChanged }: Context) {
  const timer = setInterval(() => {
    for (const { id, from_id } of all<{ id: string; from_id: string }>("SELECT id, from_id FROM requests WHERE later <= ? AND status != 'done'", Date.now())) {
      run('UPDATE requests SET later = NULL WHERE id = ?', id)
      const request = requestFor(from_id, id)!
      for (const person of [request.from, request.to]) tell(person, { t: 'request', request, due: true })
      notifyPerson(request.to, { title: `${request.fromName} te espera`, body: request.text, tag: id, path: '/' })
    }
    const over = all<{ id: string }>('SELECT id FROM users WHERE focus_until <= ?', Date.now())
    if (!over.length) return
    run('UPDATE users SET focus_until = NULL WHERE focus_until <= ?', Date.now())
    membersChanged()
    for (const { id } of over) tell(id, { t: 'focus-over' })
  }, options.sweepMs ?? 10_000)
  return () => clearInterval(timer)
}
