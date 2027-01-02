import { randomUUID } from 'node:crypto'
import { linkSync } from 'node:fs'
import { join } from 'node:path'
import type { Request, Response, Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Channel, Message } from '../../../shared/schema.ts'
import { need, parse, json, messageJson } from '../../core/http.ts'
import type { Context } from '../../core/context.ts'

export function messageRoutes(api: Router, ctx: Context) {
  const {
    one, all, run, together, filesDir, SEES, channelFor, visible, canManage, nameOf, log, broadcast, MESSAGE, complete,
    saveMentions, messageById, announce, removeFile,
  } = ctx

  api.get('/channels/:id/messages', (req, res) => {
    const { id } = parse(input.byId, req.params)
    visible(req.user.id, id)
    const { before = Number.MAX_SAFE_INTEGER, since } = parse(input.history, req.query)
    res.json(complete(since
      ? all<Message>(`${MESSAGE} WHERE m.channel_id = ? AND m.id >= ? AND m.id < ? ORDER BY m.id`, id, since, before)
      : all<Message>(`${MESSAGE} WHERE m.channel_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT 50`, id, before).reverse()))
  })

  const reachable = (userId: string, channelId: string) => {
    const channel = visible(userId, channelId) as Channel & { grouped: number } // Voice rooms have their own chat too.
    need(channel.mode === 'open' || canManage(userId, channel), 403, 'En este canal solo escribe quien lo administra.')
    if (channel.direct && !channel.grouped) {
      need(one('SELECT 1 FROM channel_members m JOIN users u ON u.id = m.user_id WHERE m.channel_id = ? AND u.id != ? AND u.disabled = 0',
        channelId, userId), 409, 'Esa persona ya no está en el equipo.')
    }
  }
  const publish = (res: Response, id: number | bigint) => { res.status(201).json(announce(id)) }
  const attach = (message: number | bigint, fileIds: string[]) =>
    fileIds.forEach((id, at) => run('INSERT INTO message_files VALUES (?,?,?)', message, id, at))
  const filesOf = (message: number) =>
    all<{ id: string }>('SELECT file_id id FROM message_files WHERE message_id = ? ORDER BY position', message).map((f) => f.id)
  api.post('/channels/:id/messages', messageJson, (req, res) => {
    const channel = parse(input.byId, req.params).id
    const { text, fileIds, replyTo = null } = parse(input.newMessage, req.body)
    reachable(req.user.id, channel)
    for (const fileId of fileIds) {
      need(one('SELECT 1 FROM files WHERE id = ? AND user_id = ?', fileId, req.user.id) &&
        !one('SELECT 1 FROM message_files WHERE file_id = ?', fileId), 400, 'Archivo no válido.')
    }
    // Quoting a message of another channel would show its text here.
    if (replyTo) need(one('SELECT 1 FROM messages WHERE id = ? AND channel_id = ?', replyTo, channel), 400, 'El mensaje al que respondes ya no existe.')
    const { lastInsertRowid } = together(() => {
      const added = run('INSERT INTO messages (channel_id, user_id, text, created, reply_to) VALUES (?,?,?,?,?)',
        channel, req.user.id, text, Date.now(), replyTo)
      attach(added.lastInsertRowid, fileIds)
      return added
    })
    saveMentions(lastInsertRowid, channel, req.user.id, text)
    publish(res, lastInsertRowid)
  })

  interface Stored { id: number; user_id: string; text: string; channel_id: string; pinned: number | null; forwarded_from: string | null }
  /** The message, if it exists and this person can see its channel. */
  const seenMessage = (req: Request) => {
    const { id } = parse(input.byMessage, req.params)
    const m = one<Stored>('SELECT * FROM messages WHERE id = ?', id)
    need(m && channelFor(req.user.id, m.channel_id), 404, 'Ese mensaje ya no existe.')
    return m
  }
  const updated = (m: Stored) => {
    const message = messageById(m.id)
    broadcast({ t: 'message-updated', message }, m.channel_id)
    return message
  }
  api.patch('/messages/:id', messageJson, (req, res) => {
    const m = seenMessage(req)
    const { text } = parse(input.editMessage, req.body)
    need(m.user_id === req.user.id, 403, 'Solo puedes editar tus mensajes.')
    need(!m.forwarded_from, 403, 'Un mensaje reenviado no se puede editar.') // It says someone else wrote it.
    need(text || filesOf(m.id).length, 400, 'El mensaje está vacío.')
    run('UPDATE messages SET text = ?, edited = ? WHERE id = ?', text, Date.now(), m.id)
    saveMentions(m.id, m.channel_id, m.user_id, text)
    res.json(updated(m))
    // Quotes of it show the new text.
    for (const r of all<Stored>('SELECT * FROM messages WHERE reply_to = ?', m.id)) updated(r)
  })
  api.delete('/messages/:id', async (req, res) => {
    const m = seenMessage(req)
    const direct = one('SELECT 1 FROM channels WHERE id = ? AND direct = 1', m.channel_id)
    need(m.user_id === req.user.id || (req.user.admin && !direct), 403, 'No puedes borrar ese mensaje.')
    if (m.user_id !== req.user.id) log(req, 'Borró un mensaje de otra persona', `${nameOf('users', m.user_id)} en ${nameOf('channels', m.channel_id)}`)
    const replies = all<Stored>('SELECT * FROM messages WHERE reply_to = ?', m.id)
    const files = filesOf(m.id)
    run('DELETE FROM messages WHERE id = ?', m.id)
    for (const file of files) await removeFile(file)
    broadcast({ t: 'message-deleted', id: m.id, channelId: m.channel_id }, m.channel_id)
    for (const r of replies) updated(r)
    res.json({ ok: true })
  })
  // A copy of the text and the files, so it stays when the original goes. Nobody is mentioned again.
  api.post('/messages/:id/forward', json, (req, res) => {
    const m = seenMessage(req)
    const { to } = parse(input.forward, req.body)
    reachable(req.user.id, to)
    // Each message owns its files, and a link takes no more disk.
    const copies = filesOf(m.id).map((from) => ({ from, id: randomUUID() }))
    for (const { from, id } of copies) linkSync(join(filesDir, from), join(filesDir, id))
    const { lastInsertRowid } = together(() => {
      for (const { from, id } of copies) run('INSERT INTO files SELECT ?, ?, name, mime, size FROM files WHERE id = ?', id, req.user.id, from)
      const added = run('INSERT INTO messages (channel_id, user_id, text, created, forwarded_from) VALUES (?,?,?,?,?)',
        to, req.user.id, m.text, Date.now(), m.forwarded_from ?? m.user_id)
      attach(added.lastInsertRowid, copies.map((c) => c.id))
      return added
    })
    publish(res, lastInsertRowid)
  })
  api.post('/messages/:id/reactions', json, (req, res) => {
    const m = seenMessage(req)
    const { emoji, super: big } = parse(input.reaction, req.body)
    // The same again takes it back; the other kind replaces it.
    if (!run('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ? AND super = ?', m.id, req.user.id, emoji, +big).changes) {
      const others = one<{ n: number }>('SELECT count(DISTINCT emoji) n FROM reactions WHERE message_id = ? AND emoji <> ?', m.id, emoji)!.n
      const there = one('SELECT 1 FROM reactions WHERE message_id = ? AND emoji = ?', m.id, emoji)
      need(there || others < input.MAX_REACTIONS, 409, `Un mensaje admite hasta ${input.MAX_REACTIONS} emojis distintos.`)
      run(`INSERT INTO reactions (message_id, user_id, emoji, super) VALUES (?,?,?,?)
        ON CONFLICT (message_id, user_id, emoji) DO UPDATE SET super = excluded.super`, m.id, req.user.id, emoji, +big)
    }
    res.json(updated(m))
  })
  api.get('/channels/:id/pins', (req, res) => {
    const { id } = visible(req.user.id, parse(input.byId, req.params).id)
    res.json(complete(all<Message>(`${MESSAGE} WHERE m.channel_id = ? AND m.pinned IS NOT NULL ORDER BY m.pinned DESC, m.id DESC`, id)))
  })
  /** The message, if this person can pin and unpin it: either of the two in a private conversation, and whoever manages the channel elsewhere. */
  const pinnable = (req: Request) => {
    const m = seenMessage(req)
    const channel = visible(req.user.id, m.channel_id)
    need(channel.direct || canManage(req.user.id, channel), 403, 'No puedes fijar mensajes en este canal.')
    const note = (action: string) => { if (!channel.direct) log(req, action, `${nameOf('users', m.user_id)} en ${channel.name}`) }
    return { m, note }
  }
  api.put('/messages/:id/pin', (req, res) => {
    const { m, note } = pinnable(req)
    if (m.pinned) return void res.json(messageById(m.id)) // Someone else got there first.
    const { n } = one<{ n: number }>('SELECT count(*) n FROM messages WHERE channel_id = ? AND pinned IS NOT NULL', m.channel_id)!
    need(n < input.MAX_PINS, 409, `Solo se pueden fijar ${input.MAX_PINS} mensajes. Desfija alguno antes.`)
    run('UPDATE messages SET pinned = ?, pinned_by = ? WHERE id = ?', Date.now(), req.user.id, m.id)
    note('Fijó un mensaje')
    res.json(updated(m))
  })
  api.delete('/messages/:id/pin', (req, res) => {
    const { m, note } = pinnable(req)
    if (!m.pinned) return void res.json(messageById(m.id))
    run('UPDATE messages SET pinned = NULL, pinned_by = NULL WHERE id = ?', m.id)
    note('Desfijó un mensaje')
    res.json(updated(m))
  })

  api.get('/search', (req, res) => {
    const { q } = parse(input.search, req.query)
    res.json(complete(all<Message>(`${MESSAGE} JOIN channels c ON c.id = m.channel_id
      WHERE ${SEES} AND (instr(fold(m.text), fold(?)) OR EXISTS (SELECT 1 FROM message_files JOIN files f ON f.id = file_id
        WHERE message_id = m.id AND instr(fold(f.name), fold(?)))) ORDER BY m.id DESC LIMIT 50`, req.user.id, q, q)))
  })
}
