// How requests are read and refused: the same answer for the same problem everywhere.
import express, { type RequestHandler } from 'express'
import { z } from 'zod'
import type {} from './sessions.ts' // `req.user`.

export class HttpError extends Error {
  status: number
  extra: object | undefined
  constructor(status: number, message: string, extra?: object) { super(message); this.status = status; this.extra = extra }
}

export function need(ok: unknown, status: number, message: string): asserts ok {
  if (!ok) throw new HttpError(status, message)
}
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  const issue = result.error.issues[0]!
  throw new HttpError(400, issue.message.startsWith('Invalid') ? 'Datos no válidos.' : issue.message)
}

export const json = express.json({ limit: '64kb' })
/** The longest message fits even if every character is escaped. */
export const messageJson = express.json({ limit: '256kb' })
export const admin: RequestHandler = (req, _res, next) => { need(req.user.admin, 403, 'Solo para administradores.'); next() }
