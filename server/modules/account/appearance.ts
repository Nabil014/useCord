// Your photo, banner, colors and lettering.
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import express, { type Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { HttpError, need, parse, json } from '../../core/http.ts'
import { imageType, isGif } from '../../core/file-types.ts'
import type { Context } from '../../core/context.ts'

export function appearanceRoutes(api: Router, ctx: Context) {
  const { run, avatarDir, membersChanged } = ctx

  api.put('/me/avatar', express.raw({ type: () => true, limit: input.MAX_ANIMATED_AVATAR_MB * 1048576 }), async (req, res) => {
    const data = parse(input.avatarImage, req.body)
    const animated = input.animatedImage(data)
    need(animated || data.length <= 1048576, 413, 'La foto fija admite hasta 1 MB.')
    need(animated || imageType(req.body), 400, 'La foto tiene que ser GIF, PNG, JPEG o WebP.')
    await writeFile(join(avatarDir, req.user.id), req.body)
    run('UPDATE users SET avatar = avatar + 1 WHERE id = ?', req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.delete('/me/avatar', async (req, res) => {
    run('UPDATE users SET avatar = 0 WHERE id = ?', req.user.id)
    await rm(join(avatarDir, req.user.id), { force: true })
    membersChanged()
    res.json({ ok: true })
  })
  api.get('/avatars/:id', (req, res, next) => {
    const { id } = parse(input.byId, req.params)
    res.set({ 'Cache-Control': 'private, no-cache', 'Content-Type': 'application/octet-stream' })
    res.sendFile(id, { root: avatarDir }, (err) => err && next(new HttpError(404, 'No hay foto.')))
  })
  // Beside the photos, so the backups already include them.
  const bannerFile = (id: string) => id + '.banner'
  api.put('/me/banner', express.raw({ type: () => true, limit: input.MAX_BANNER_MB * 1048576 }), async (req, res) => {
    need(Buffer.isBuffer(req.body) && (imageType(req.body) || isGif(req.body)), 400, 'El banner tiene que ser GIF, PNG, JPEG o WebP.')
    await writeFile(join(avatarDir, bannerFile(req.user.id)), req.body)
    run('UPDATE users SET banner = ? WHERE id = ?', Date.now(), req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.delete('/me/banner', async (req, res) => {
    run('UPDATE users SET banner = 0 WHERE id = ?', req.user.id)
    await rm(join(avatarDir, bannerFile(req.user.id)), { force: true })
    membersChanged()
    res.json({ ok: true })
  })
  api.get('/banners/:id', (req, res, next) => {
    const { id } = parse(input.byId, req.params)
    res.set({ 'Cache-Control': 'private, max-age=60', 'Content-Type': 'application/octet-stream' })
    res.sendFile(bannerFile(id), { root: avatarDir }, (err) => err && next(new HttpError(404, 'No hay banner.')))
  })
  api.put('/me/colors', json, (req, res) => {
    const { color, accent } = parse(input.profileColors, req.body)
    run('UPDATE users SET color = ?, accent = ? WHERE id = ?', color, accent, req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.delete('/me/colors', (req, res) => {
    run('UPDATE users SET color = NULL, accent = NULL WHERE id = ?', req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
  api.put('/me/look', json, (req, res) => {
    const { lettering, frame } = parse(input.profileLook, req.body)
    run('UPDATE users SET lettering = ?, frame = ? WHERE id = ?', lettering, frame, req.user.id)
    membersChanged()
    res.json({ ok: true })
  })
}
