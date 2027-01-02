// Calls put into text. Each browser writes down its own microphone and sends only the words: no audio gets here.
// A finished transcript becomes a message of that chat with a text file, so it is read, downloaded, deleted and
// kept from others like any other file.
import { randomUUID } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RequestHandler, Router } from 'express'
import type { z } from 'zod'
import { byId, transcriptParams, type ServerEvent } from '../../../shared/schema.ts'
import { MAX_LINES, TINYASR_FILES, TRANSCRIPT_MIME, summary, transcriptLine, type LiveLine, type Mark, type Summary, type Transcribing, type TranscriptEvent } from '../../../shared/transcription.ts'
import type { openDb } from '../../core/db.ts'

interface Deps {
  db: ReturnType<typeof openDb>
  filesDir: string
  engineDir: string
  graceMs: number
  /** Who is in the call right now. */
  people: (channelId: string) => string[]
  /** The app's own checks, so errors are answered like everywhere else. */
  need: (ok: unknown, status: number, message: string) => asserts ok
  parse: <T extends z.ZodType>(schema: T, data: unknown) => z.output<T>
  /** Who is transcribing changed: tell everyone. */
  changed: () => void
  announce: (messageId: number | bigint) => void
  /** One that started at that time is now a file, or nothing if nobody spoke. */
  finished: (channelId: string, started: number, file: string | null) => void
  summed: (file: string, userId: string, summary: Summary) => void
  /** To the people in that call. */
  tell: (channelId: string, event: TranscriptEvent) => void
  /** To whoever can see that chat. */
  broadcast: (event: ServerEvent, channelId: string) => void
  /** The chat a transcript's file was sent to, if this person can see it. */
  fileChannel: (userId: string, fileId: string) => string | undefined
}
interface Row { id: string; channel_id: string; user_id: string; started: number; ended: number | null }

/** 00:42, or 1:02:07 in a long call. Counted from the start, so it reads the same in every time zone. */
function clock(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  return (s >= 3600 ? `${Math.floor(s / 3600)}:` : '') + `${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}

export function createTranscripts(deps: Deps) {
  const { db, filesDir, engineDir, graceMs, people, parse, changed, announce, tell, broadcast, fileChannel, finished, summed } = deps
  const need: Deps['need'] = deps.need
  const inCall = (channelId: string, userId: string) => people(channelId).includes(userId)
  const { one, all, run, together } = db
  /** Who has been in each call being transcribed: their last words may arrive after they leave. */
  const heard = new Map<string, Set<string>>()
  const closing = new Map<string, NodeJS.Timeout>()
  const emptied = new Map<string, NodeJS.Timeout>()
  /** The server is closing: sockets still leave after the database has. */
  let stopped = false

  const running = () => all<Row>('SELECT * FROM transcripts WHERE ended IS NULL')
  const of = (channelId: string) => one<Row>('SELECT * FROM transcripts WHERE channel_id = ? AND ended IS NULL', channelId)
  const active = (): Record<string, Transcribing> =>
    Object.fromEntries((stopped ? [] : running()).map((t) => [t.channel_id, { id: t.id, by: t.user_id }]))

  const forget = (id: string) => {
    for (const timers of [closing, emptied]) { clearTimeout(timers.get(id)); timers.delete(id) }
    heard.delete(id)
  }

  const lineRows = (id: string) => all<{ userId: string; name: string; at: number; text: string }>(`SELECT l.user_id userId, u.name, l.at, l.text
    FROM transcript_lines l JOIN users u ON u.id = l.user_id WHERE l.transcript_id = ? ORDER BY l.at, l.rowid`, id)
  const markRows = (id: string) => all<{ userId: string; name: string; at: number }>(`SELECT m.user_id userId, u.name, m.at
    FROM transcript_marks m JOIN users u ON u.id = m.user_id WHERE m.transcript_id = ? ORDER BY m.at, m.rowid`, id)

  /** Turns it into a message, or drops it if nothing was said. */
  function publish(id: string) {
    forget(id)
    const t = one<Row>('SELECT * FROM transcripts WHERE id = ?', id)
    if (!t) return // Its channel was deleted.
    const lines = lineRows(id)
    const done = (empty: boolean, file?: string) => tell(t.channel_id, { t: 'transcript-done', channelId: t.channel_id, transcript: id, empty, file })
    if (!lines.length) { run('DELETE FROM transcripts WHERE id = ?', id); finished(t.channel_id, t.started, null); done(true); return }
    const names = [...new Set(lines.map((l) => l.name))]
    const length = (t.ended ?? Date.now()) - t.started
    const people = names.length === 1 ? '1 persona' : `${names.length} personas`
    const minutes = Math.max(1, Math.round(length / 60_000))
    // A mark belongs to the last sentence said before it, or to the first one.
    const marked = new Map<number, string[]>()
    for (const mark of markRows(id)) {
      const at = Math.max(0, lines.findLastIndex((l) => l.at <= mark.at))
      marked.set(at, [...new Set([...(marked.get(at) ?? []), mark.name])])
    }
    const written = (l: typeof lines[number]) => `[${clock(l.at - t.started)}] ${l.name}: ${l.text}`
    const moments = [...marked].sort((a, b) => a[0] - b[0]).map(([at, who]) => `★ ${written(lines[at]!)} (lo marcó ${who.join(', ')})`)
    const body = [
      'Transcripción de la llamada',
      `Participan: ${names.join(', ')}`,
      `Duración: ${clock(length)}`,
      'La escribe un programa a partir de la voz: puede tener errores.',
      '',
      ...(moments.length ? ['Momentos marcados', ...moments, '', 'Todo lo que se dijo'] : []),
      ...lines.map((l, i) => (marked.has(i) ? '★ ' : '') + written(l)),
      '',
    ].join('\n')
    const file = randomUUID()
    writeFileSync(join(filesDir, file), body, { flag: 'wx' })
    const message = together(() => {
      run('INSERT INTO files VALUES (?,?,?,?,?)', file, t.user_id, 'transcripcion.txt', TRANSCRIPT_MIME, Buffer.byteLength(body))
      const { lastInsertRowid } = run('INSERT INTO messages (channel_id, user_id, text, created) VALUES (?,?,?,?)',
        t.channel_id, t.user_id, `Transcripción de la llamada · ${people} · ${minutes} min`, Date.now())
      run('INSERT INTO message_files VALUES (?,?,?)', lastInsertRowid, file, 0)
      run('DELETE FROM transcripts WHERE id = ?', id)
      return lastInsertRowid
    })
    announce(message)
    finished(t.channel_id, t.started, file)
    done(false, file)
  }

  /** Stops taking notes. The message waits a moment, for the words each browser still has to send. */
  function end(id: string) {
    run('UPDATE transcripts SET ended = ? WHERE id = ? AND ended IS NULL', Date.now(), id)
    clearTimeout(emptied.get(id))
    emptied.delete(id)
    if (!closing.has(id)) closing.set(id, setTimeout(() => publish(id), graceMs))
  }

  const stop = (channelId: string) => { const t = of(channelId); if (t) { end(t.id); changed() } }

  /** Called when people come and go. An empty room ends its transcript, unless someone is back at once. */
  function watch() {
    if (stopped) return
    for (const t of running()) {
      const seen = heard.get(t.id) ?? new Set<string>()
      heard.set(t.id, seen)
      const inside = people(t.channel_id)
      for (const user of inside) seen.add(user)
      if (inside.length) {
        clearTimeout(emptied.get(t.id))
        emptied.delete(t.id)
      } else if (!emptied.has(t.id)) {
        emptied.set(t.id, setTimeout(() => { end(t.id); changed() }, graceMs))
      }
    }
  }

  // Ones that were closing when the server stopped.
  for (const { id } of all<{ id: string }>('SELECT id FROM transcripts WHERE ended IS NOT NULL')) closing.set(id, setTimeout(() => publish(id), graceMs))

  function routes(api: Router, json: RequestHandler, room: (userId: string, id: string) => string, enter: typeof room) {
    const available = () => Object.keys(TINYASR_FILES).every((f) => existsSync(join(engineDir, f)))
    api.get('/transcription', (_req, res) => { res.json({ available: available() }) })

    const seen = (userId: string, params: unknown) => {
      const { id } = parse(byId, params)
      const channel = fileChannel(userId, id)
      need(channel, 404, 'Esa transcripción ya no existe.')
      return { id, channel }
    }
    const saved = (fileId: string) => one<{ body: string; name: string }>(
      'SELECT s.body, u.name FROM summaries s JOIN users u ON u.id = s.user_id WHERE s.file_id = ?', fileId)

    api.get('/files/:id/summary', (req, res) => {
      const row = saved(seen(req.user.id, req.params).id)
      res.json(row ? { summary: JSON.parse(row.body), by: row.name } : { summary: null })
    })

    api.post('/files/:id/summary', json, (req, res) => {
      const { id, channel } = seen(req.user.id, req.params)
      const body = parse(summary, req.body)
      if (!saved(id)) { // The first one stays: everyone reads the same.
        run('INSERT INTO summaries VALUES (?,?,?,?)', id, req.user.id, JSON.stringify(body), Date.now())
        broadcast({ t: 'summary', channelId: channel, file: id }, channel)
        summed(id, req.user.id, body)
      }
      res.status(201).json({ ok: true })
    })

    api.post('/voice/:id/transcript', (req, res) => {
      const channel = room(req.user.id, parse(byId, req.params).id)
      need(available(), 409, 'Este servidor no tiene instalada la transcripción.')
      need(inCall(channel, req.user.id), 409, 'Primero entra en la llamada.')
      let t = of(channel) // Two people pressing at once start one.
      if (!t) {
        run('INSERT INTO transcripts VALUES (?,?,?,?,NULL)', randomUUID(), channel, req.user.id, Date.now())
        t = of(channel)!
        changed()
      }
      res.status(201).json({ id: t.id, by: t.user_id })
    })

    api.post('/voice/:id/transcript/:transcript/lines', json, (req, res) => {
      const { id, transcript } = parse(transcriptParams, req.params)
      const channel = enter(req.user.id, id) // Who was let in is written down too, and is told so.
      const { text, ago } = parse(transcriptLine, req.body)
      const t = one<Row>('SELECT * FROM transcripts WHERE id = ? AND channel_id = ?', transcript, channel)
      need(t, 404, 'Esa transcripción ya terminó.')
      need(inCall(channel, req.user.id) || heard.get(t.id)?.has(req.user.id), 409, 'No estás en la llamada.')
      const { n } = one<{ n: number }>('SELECT count(*) n FROM transcript_lines WHERE transcript_id = ?', t.id)!
      need(n < MAX_LINES, 409, 'La transcripción llegó a su límite.')
      const at = Date.now() - ago
      run('INSERT INTO transcript_lines VALUES (?,?,?,?)', t.id, req.user.id, at, text)
      const line: LiveLine = { userId: req.user.id, at: at - t.started, text }
      tell(channel, { t: 'transcript-line', channelId: channel, transcript: t.id, line })
      res.status(201).json({ ok: true })
    })

    /** The one going on in this call, for someone who is in it. */
    const going = (userId: string, params: unknown) => {
      const { id, transcript } = parse(transcriptParams, params)
      const channel = room(userId, id)
      const t = one<Row>('SELECT * FROM transcripts WHERE id = ? AND channel_id = ? AND ended IS NULL', transcript, channel)
      need(t, 404, 'Esa transcripción ya terminó.')
      need(inCall(channel, userId), 409, 'Primero entra en la llamada.')
      return t
    }

    api.get('/voice/:id/transcript/:transcript', (req, res) => {
      const t = going(req.user.id, req.params)
      const after = <T extends { userId: string; at: number }>({ userId, at }: T) => ({ userId, at: at - t.started })
      res.json({
        elapsed: Date.now() - t.started,
        lines: lineRows(t.id).map((l) => ({ ...after(l), text: l.text })),
        marks: markRows(t.id).map(after),
      })
    })

    api.post('/voice/:id/transcript/:transcript/marks', (req, res) => {
      const t = going(req.user.id, req.params)
      const now = Date.now()
      // Pressing twice in a row is one moment.
      if (!one('SELECT 1 FROM transcript_marks WHERE transcript_id = ? AND user_id = ? AND at > ?', t.id, req.user.id, now - 3000)) {
        const { n } = one<{ n: number }>('SELECT count(*) n FROM transcript_marks WHERE transcript_id = ?', t.id)!
        need(n < MAX_LINES, 409, 'La transcripción llegó a su límite.')
        run('INSERT INTO transcript_marks VALUES (?,?,?)', t.id, req.user.id, now)
        const mark: Mark = { userId: req.user.id, at: now - t.started }
        tell(t.channel_id, { t: 'transcript-mark', channelId: t.channel_id, transcript: t.id, mark })
      }
      res.status(201).json({ ok: true })
    })

    api.delete('/voice/:id/transcript', (req, res) => {
      const channel = room(req.user.id, parse(byId, req.params).id)
      need(inCall(channel, req.user.id), 409, 'Primero entra en la llamada.')
      stop(channel)
      res.json({ ok: true })
    })
  }

  const close = () => { stopped = true; for (const timers of [closing, emptied]) { for (const t of timers.values()) clearTimeout(t); timers.clear() } }
  return { active, watch, stop, routes, close }
}
