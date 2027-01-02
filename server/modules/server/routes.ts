// The server's own profile: name, photo and theme.
import express, { type Router } from 'express'
import * as input from '../../../shared/schema.ts'
import { need, parse, admin } from '../../core/http.ts'
import { imageType } from '../../core/file-types.ts'
import type { Context } from '../../core/context.ts'

export function serverRoutes(api: Router, ctx: Context) {
  const { one, run, serverProfile, log, broadcast } = ctx

  api.get('/server/avatar', (_req, res) => {
    const { photo } = one<{ photo: Uint8Array | null }>('SELECT photo FROM server_profile')!
    need(photo, 404, 'No hay foto.')
    const bytes = Buffer.from(photo)
    res.set('Cache-Control', 'private, no-cache').type(imageType(bytes)!).send(bytes)
  })

  api.patch('/server', admin, express.json({ limit: '512kb' }), (req, res) => {
    const { name, photo, theme } = parse(input.serverUpdate, req.body)
    if (photo !== undefined) {
      const bytes = photo === null ? null : Buffer.from(photo, 'base64')
      need(bytes === null || imageType(bytes), 400, 'La foto tiene que ser PNG, JPEG o WebP.')
      run('UPDATE server_profile SET photo = ?, revision = revision + 1', bytes)
    }
    run('UPDATE server_profile SET name = ?, theme = coalesce(?, theme)', name, theme ?? null)
    log(req, 'Editó el perfil del servidor', name)
    const server = serverProfile()
    broadcast({ t: 'server', server })
    res.json(server)
  })
}
