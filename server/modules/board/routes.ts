import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import express, { type Router } from 'express'
import * as input from '../../../shared/schema.ts'
import type { Board, BoardElement } from '../../../shared/schema.ts'
import { need, parse } from '../../core/http.ts'
import { DAY } from '../../core/crypto.ts'
import { imageType, isGif } from '../../core/file-types.ts'
import { elementsOf } from './elements.ts'
import type { Context } from '../../core/context.ts'

export function boardRoutes(api: Router, ctx: Context) {
  const { one, all, run, together, filesDir, visible, toBoard, removeFile } = ctx

  // ---- whiteboards. Whoever sees the channel draws on its board. ----
  /** What was deleted stays a day, so that a window that was offline finds out; then its images go too. */
  const tidyBoard = async (channelId: string) => {
    const old = Date.now() - DAY
    run('DELETE FROM board_elements WHERE channel_id = ? AND deleted = 1 AND updated < ?', channelId, old)
    const unused = all<{ file: string }>(`DELETE FROM board_images WHERE channel_id = ? AND created < ? AND NOT EXISTS
      (SELECT 1 FROM board_elements e WHERE e.channel_id = board_images.channel_id AND e.image = board_images.id)
      AND NOT EXISTS (SELECT 1 FROM meetings m WHERE m.channel_id = board_images.channel_id AND instr(m.board, board_images.id)) RETURNING file_id file`, channelId, old)
    for (const { file } of unused) await removeFile(file)
  }
  api.get('/channels/:id/board', async (req, res) => {
    const { id } = visible(req.user.id, parse(input.byId, req.params).id)
    await tidyBoard(id)
    const board: Board = {
      elements: elementsOf(ctx, id),
      images: all<{ id: string }>('SELECT id FROM board_images WHERE channel_id = ?', id).map((i) => i.id),
    }
    res.json(board)
  })
  /** Saves the elements that changed. Answers with the ones that someone else had already changed more. */
  api.post('/channels/:id/board', express.json({ limit: '4mb' }), (req, res) => {
    const { id } = visible(req.user.id, parse(input.byId, req.params).id)
    const { elements } = parse(input.boardChanges, req.body)
    const saved: BoardElement[] = [], newer: BoardElement[] = []
    const total = () => one<{ n: number; size: number }>('SELECT count(*) n, coalesce(sum(length(data)), 0) size FROM board_elements WHERE channel_id = ? AND deleted = 0', id)!
    together(() => {
      const before = total()
      for (const e of elements) {
        const old = one<{ version: number; versionNonce: number; data: string }>(
          'SELECT version, nonce versionNonce, data FROM board_elements WHERE channel_id = ? AND id = ?', id, e.id)
        if (old && !input.replaces(e, old)) {
          if (input.replaces(old, e)) newer.push(JSON.parse(old.data))
          continue
        }
        run('INSERT OR REPLACE INTO board_elements VALUES (?,?,?,?,?,?,?,?)',
          id, e.id, e.version, e.versionNonce, Number(e.isDeleted), e.fileId ?? null, JSON.stringify(e), Date.now())
        saved.push(e)
      }
      const after = total() // A full board can still be emptied.
      need(after.n <= input.MAX_BOARD_ELEMENTS || after.n <= before.n, 413, `La pizarra admite hasta ${input.MAX_BOARD_ELEMENTS} elementos. Borra algo para seguir.`)
      need(after.size <= input.MAX_BOARD_MB * 1048576 || after.size <= before.size, 413, 'La pizarra está llena. Borra algo para seguir.')
    })
    if (saved.length) toBoard(id, { t: 'board', channelId: id, elements: saved })
    res.json({ newer })
  })
  api.put('/channels/:id/board/images/:image', express.raw({ type: () => true, limit: input.MAX_BOARD_IMAGE_MB * 1048576 }), async (req, res) => {
    const { id, image } = parse(input.boardImage, req.params)
    visible(req.user.id, id)
    const mime = Buffer.isBuffer(req.body) && (imageType(req.body) ?? (isGif(req.body) ? 'image/gif' : null))
    need(mime, 400, 'La imagen tiene que ser PNG, JPEG, WebP o GIF.')
    const there = () => one('SELECT 1 FROM board_images WHERE channel_id = ? AND id = ?', id, image)
    if (there()) return void res.json({ ok: true }) // An image never changes: its name comes from its contents.
    const file = randomUUID()
    await writeFile(join(filesDir, file), req.body)
    try {
      visible(req.user.id, id) // While it was being written the channel could go, or fill up.
      if (there()) return void res.json({ ok: true })
      need(one<{ n: number }>('SELECT count(*) n FROM board_images WHERE channel_id = ?', id)!.n < input.MAX_BOARD_IMAGES, 413, `La pizarra admite hasta ${input.MAX_BOARD_IMAGES} imágenes.`)
      together(() => {
        run('INSERT INTO files VALUES (?,?,?,?,?)', file, req.user.id, 'pizarra', mime, req.body.length)
        run('INSERT INTO board_images VALUES (?,?,?,?)', id, image, file, Date.now())
      })
      res.status(201).json({ ok: true })
    } finally {
      if (!one('SELECT 1 FROM files WHERE id = ?', file)) await rm(join(filesDir, file), { force: true })
    }
  })
  api.get('/channels/:id/board/images/:image', (req, res) => {
    const { id, image } = parse(input.boardImage, req.params)
    visible(req.user.id, id)
    const f = one<{ id: string; mime: string }>('SELECT f.id, f.mime FROM board_images b JOIN files f ON f.id = b.file_id WHERE b.channel_id = ? AND b.id = ?', id, image)
    need(f, 404, 'Esa imagen ya no existe.')
    res.type(f.mime)
    res.set('Cache-Control', 'private, max-age=86400')
    res.sendFile(f.id, { root: filesDir, dotfiles: 'deny' })
  })
}
