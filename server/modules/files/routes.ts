import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { HttpError, need, parse } from '../../core/http.ts'
import { INLINE } from '../../core/file-types.ts'
import type { Context } from '../../core/context.ts'

export function fileRoutes(api: Router, ctx: Context) {
  const { one, run, maxUpload, filesDir, channelFor } = ctx

  api.post('/files', async (req, res) => {
    const name = parse(input.upload, req.query).name.replace(/[\\/\p{Cc}]/gu, '_').slice(0, 200) || 'archivo'
    const tooBig = () => new HttpError(413, `El archivo supera el límite de ${Math.round(maxUpload / 1048576)} MB.`)
    if (Number(req.headers['content-length']) > maxUpload) throw tooBig()
    const id = randomUUID(), path = join(filesDir, id)
    let size = 0
    const count = new Transform({
      transform(chunk: Buffer, _enc, done) { size += chunk.length; done(size > maxUpload ? tooBig() : null, chunk) },
    })
    try {
      await pipeline(req, count, createWriteStream(path, { flags: 'wx' }))
    } catch (e) {
      await rm(path, { force: true })
      throw e
    }
    const mime = String(req.headers['content-type'] ?? '').split(';')[0] || 'application/octet-stream'
    run('INSERT INTO files VALUES (?,?,?,?,?)', id, req.user.id, name, mime, size)
    res.status(201).json({ id, name, size })
  })
  api.get('/files/:id', (req, res) => {
    const f = one<{ id: string; name: string; mime: string; user_id: string; channel: string | null }>(
      `SELECT f.*, m.channel_id channel FROM files f LEFT JOIN message_files mf ON mf.file_id = f.id
      LEFT JOIN messages m ON m.id = mf.message_id WHERE f.id = ?`, parse(input.byId, req.params).id)
    // Sent files follow their channel; one not sent yet belongs to whoever uploaded it.
    need(f && (f.channel ? channelFor(req.user.id, f.channel) : f.user_id === req.user.id), 404, 'Ese archivo ya no existe.')
    const inline = INLINE.has(f.mime) // Anything else (HTML, SVG…) could run scripts on our origin.
    res.attachment(f.name)
    if (inline) res.set('Content-Disposition', 'inline')
    res.type(inline ? f.mime : 'application/octet-stream')
    res.set('Cache-Control', 'private, max-age=86400')
    res.sendFile(f.id, { root: filesDir, dotfiles: 'deny' })
  })
}
