// Meetings: what goes on in a room from its first people until the last one leaves, and what is left afterwards.
import { randomUUID } from 'node:crypto'
import type { RoomServiceClient } from 'livekit-server-sdk'
import { ownerOf } from '../../../shared/owner.ts'
import { TEMPLATES, type Card, type Channel, type Decision, type LiveMeeting, type MeetingBrief, type MeetingTask, type Notes, type Poll, type TemplateId } from '../../../shared/schema.ts'
import type { Summary } from '../../../shared/transcription.ts'
import type { Access } from '../../core/access.ts'
import type { Db } from '../../core/db.ts'
import type { Realtime } from '../../core/realtime.ts'
import type { Work } from '../requests/store.ts'
import { elementsOf } from '../board/elements.ts'
import { stickies } from './stickies.ts'

interface Deps {
  db: Db; access: Access; realtime: Realtime; rooms: RoomServiceClient; work: Work
  /** Who is in that room right now. */
  people: (channelId: string) => string[]
  /** How long an empty room waits for its people. */
  graceMs: number
  stopTranscript: (channelId: string) => void
}
export interface Row {
  id: string; channel_id: string | null; place: string; title: string; template: TemplateId | null; template_at: number | null; topic: number
  timer_ends: number | null; timer_total: number | null; started: number; ended: number | null
  summary: string | null; notes: string; board: string | null; sent: number | null
}
/** What a browser has to leave a room by itself when it is over for everyone. */
const LEAVE_MS = 3000

export function createMeetings({ db, access, realtime, rooms, work, people, graceMs, stopTranscript }: Deps) {
  const { one, all, run, together } = db
  const { SEES, channelFor, isPrivateCall } = access
  const { broadcast, tell, toBoard, teamChanged, topics, clients } = realtime
  const emptied = new Map<string, NodeJS.Timeout>()
  /** Ended for everyone while they leave: being still there doesn't start another. */
  const over = new Set<string>()
  let stopped = false

  const byId = (id: string) => one<Row>('SELECT * FROM meetings WHERE id = ?', id)
  const running = (channelId: string) => one<Row>('SELECT * FROM meetings WHERE channel_id = ? AND ended IS NULL', channelId)
  const attendees = (id: string) => all<{ id: string; name: string }>(`SELECT u.id, u.name FROM meeting_people p JOIN users u ON u.id = p.user_id
    WHERE p.meeting_id = ? AND p.attended = 1 ORDER BY u.name`, id)
  const attended = (id: string, userId: string) => !!one('SELECT 1 FROM meeting_people WHERE meeting_id = ? AND user_id = ? AND attended = 1', id, userId)

  // ---- what the room has on the table ----
  const notesOf = (channelId: string): Notes => one<Notes>('SELECT text, version FROM notes WHERE channel_id = ?', channelId) ?? { text: '', version: 0 }
  const cardsOf = (channelId: string) => all<Card>('SELECT id, text, col "column" FROM cards WHERE channel_id = ? ORDER BY position', channelId)
  const pollOf = (meetingId: string): Poll | null => {
    const p = one<{ id: string; userId: string; question: string; options: string; closed: number }>(
      'SELECT id, user_id userId, question, options, closed FROM polls WHERE meeting_id = ? ORDER BY rowid DESC LIMIT 1', meetingId)
    if (!p) return null
    const votes = Object.fromEntries(all<{ user: string; option: number }>('SELECT user_id user, option FROM poll_votes WHERE poll_id = ?', p.id).map((v) => [v.user, v.option]))
    return { ...p, options: JSON.parse(p.options) as string[], votes, closed: !!p.closed }
  }
  const liveOf = (channelId: string): LiveMeeting | null => {
    const m = running(channelId), now = Date.now()
    return m ? {
      id: m.id, template: m.template, topic: m.topic, elapsed: m.template_at ? now - m.template_at : 0, poll: pollOf(m.id),
      timer: m.timer_ends && m.timer_ends > now ? { left: m.timer_ends - now, total: m.timer_total! } : null,
    } : null
  }
  const changed = (channelId: string) => broadcast({ t: 'meeting', channelId, live: liveOf(channelId) }, channelId)
  /** To whoever can read it: those who see the room or, if it is gone, those who were there. */
  const saved = (id: string) => {
    const m = byId(id)
    if (m?.channel_id) broadcast({ t: 'meeting-saved', id, channelId: m.channel_id }, m.channel_id)
    else if (m) for (const p of attendees(id)) tell(p.id, { t: 'meeting-saved', id, channelId: '' })
  }

  // ---- beginning and end ----
  /** The one going on in the room, or a new one. */
  const ensure = (channel: Pick<Channel, 'id' | 'name'>) => {
    const now = running(channel.id)
    if (now) return now
    const id = randomUUID()
    together(() => {
      run('INSERT INTO meetings (id, channel_id, place, started) VALUES (?,?,?,?)', id, channel.id, channel.name, Date.now())
      for (const user of people(channel.id)) run('INSERT INTO meeting_people VALUES (?,?,1,NULL)', id, user)
    })
    return byId(id)!
  }

  /** Whether something was left of it. Talking without writing anything down leaves nothing to read. */
  const worthKeeping = (m: Row) => !!one(`SELECT 1 WHERE ? OR ? OR ? OR EXISTS (SELECT 1 FROM decisions WHERE meeting_id = ?) OR EXISTS (SELECT 1 FROM meeting_tasks WHERE meeting_id = ?)
    OR EXISTS (SELECT 1 FROM polls WHERE meeting_id = ?) OR EXISTS (SELECT 1 FROM meeting_files WHERE meeting_id = ?)
    OR EXISTS (SELECT 1 FROM transcripts WHERE channel_id = ? AND started >= ?)`,
    Number(!!m.template), Number(!!m.board), Number(!!m.notes), m.id, m.id, m.id, m.id, m.channel_id, m.started)

  /** A copy of the whiteboard, if someone drew on it during the meeting. The drawing itself stays in the room. */
  const copyBoard = (channelId: string, since: number) => {
    if (!one('SELECT 1 FROM board_elements WHERE channel_id = ? AND updated >= ?', channelId, since)) return null
    const elements = elementsOf(db, channelId, false)
    return elements.length ? JSON.stringify(elements) : null
  }

  function end(m: Row, by: string | null = null) {
    clearTimeout(emptied.get(m.id))
    emptied.delete(m.id)
    const { channel_id: channelId } = m
    const ended = together(() => {
      const notes = channelId ? one<{ text: string }>('SELECT text FROM notes WHERE channel_id = ? AND updated >= ?', channelId, m.started)?.text.trim() ?? '' : ''
      const row = { ...m, notes, board: channelId ? copyBoard(channelId, m.started) : null }
      run('UPDATE polls SET closed = 1 WHERE meeting_id = ?', m.id)
      run('UPDATE meetings SET ended = ?, notes = ?, board = ? WHERE id = ?', Date.now(), row.notes, row.board, m.id)
      return row
    })
    const kept = worthKeeping(ended), were = attendees(m.id)
    if (!kept) run('DELETE FROM meetings WHERE id = ?', m.id)
    for (const p of were) tell(p.id, { t: 'meeting-over', id: m.id, channelId: channelId ?? '', title: titleOf(m), kept: kept && !!readable(p.id, m.id), by })
    if (channelId) changed(channelId)
    if (kept) saved(m.id)
  }

  /** For everyone: the transcript ends too, and whoever doesn't leave is taken out. */
  function finish(m: Row, by: string) {
    const channelId = m.channel_id!, inside = people(channelId)
    over.add(channelId)
    stopTranscript(channelId)
    end(m, by)
    setTimeout(() => {
      if (stopped) return
      const still = people(channelId)
      for (const user of inside) if (still.includes(user)) rooms.removeParticipant(channelId, user).catch(() => {})
      over.delete(channelId)
    }, LEAVE_MS).unref()
  }

  /** Called when people come and go. */
  function watch() {
    if (stopped) return
    const busy = new Set([...clients()].flatMap((ws) => (ws.readyState === 1 && ws.voice ? [ws.voice] : [])))
    for (const id of over) if (!busy.has(id)) over.delete(id)
    for (const id of busy) {
      if (over.has(id) || running(id) || people(id).length < 2 || isPrivateCall(id)) continue
      const channel = one<{ id: string; name: string }>('SELECT id, name FROM channels WHERE id = ?', id)
      if (channel) { ensure(channel); changed(id) }
    }
    for (const m of all<Row>('SELECT * FROM meetings WHERE ended IS NULL')) {
      const inside = m.channel_id ? people(m.channel_id) : []
      for (const user of inside) run('INSERT INTO meeting_people VALUES (?,?,1,NULL) ON CONFLICT DO NOTHING', m.id, user)
      const title = m.channel_id ? topics.get(m.channel_id) : undefined // What the room said it was doing.
      if (title && title !== m.title) run('UPDATE meetings SET title = ? WHERE id = ?', title, m.id)
      if (inside.length) { clearTimeout(emptied.get(m.id)); emptied.delete(m.id) }
      else if (!emptied.has(m.id)) emptied.set(m.id, setTimeout(() => { emptied.delete(m.id); const now = byId(m.id); if (now && !now.ended) end(now) }, graceMs))
    }
  }

  // ---- what the transcript brings ----
  const ofTranscript = (channelId: string, started: number) =>
    one<Row>('SELECT * FROM meetings WHERE channel_id = ? AND started <= ? ORDER BY started DESC LIMIT 1', channelId, started)
  function transcribed(channelId: string, started: number, file: string | null) {
    const m = ofTranscript(channelId, started)
    if (!m) return
    if (file) run('INSERT INTO meeting_files VALUES (?,?)', file, m.id)
    else if (m.ended && !worthKeeping(m)) run('DELETE FROM meetings WHERE id = ?', m.id)
    broadcast({ t: 'meeting-saved', id: m.id, channelId }, channelId)
  }
  /** Its decisions go to the log, and its tasks to whoever they name. */
  function summed(file: string, userId: string, summary: Summary) {
    const m = one<Row>('SELECT m.* FROM meetings m JOIN meeting_files f ON f.meeting_id = m.id WHERE f.file_id = ?', file)
    if (!m) return
    const before = m.summary ? JSON.parse(m.summary) as Summary : null // A call transcribed in two parts.
    const whole = before ? { ...summary, resumen: `${before.resumen}\n\n${summary.resumen}`, pendientes: [...before.pendientes, ...summary.pendientes] } : summary
    const were = attendees(m.id)
    run('UPDATE meetings SET summary = ? WHERE id = ?', JSON.stringify(whole), m.id)
    for (const text of summary.decisiones) addDecision(m.id, userId, { text })
    for (const text of summary.tareas) addTask(m.id, userId, text.slice(0, 300), ownerOf(text, were))
    saved(m.id)
  }

  // ---- decisions and tasks ----
  const addDecision = (meetingId: string, userId: string, { text, why = '', discarded = '' }: { text: string; why?: string; discarded?: string }) => {
    run('INSERT INTO decisions VALUES (?,?,?,?,?,?,?)', randomUUID(), meetingId, userId, text, why, discarded, Date.now())
  }
  /** Puts it in that person's list. */
  const give = (from: string, to: string, text: string) => {
    const id = work.createTask(from, { to, text })
    tell(to, { t: 'task', task: work.taskById(id)! })
    teamChanged()
    return id
  }
  const addTask = (meetingId: string, from: string, text: string, to: string | null) => {
    let task: string | null = null
    try { task = to && give(from, to, text) } catch { /* Their list is full: it stays for someone to take. */ }
    run('INSERT INTO meeting_tasks VALUES (?,?,?,?)', randomUUID(), meetingId, text, task)
  }
  const TASKS = `SELECT mt.id, coalesce(t.text, mt.text) text, t.user_id userId, t.done IS NOT NULL done FROM meeting_tasks mt LEFT JOIN tasks t ON t.id = mt.task_id`
  const asTasks = (rows: (Omit<MeetingTask, 'done'> & { done: number })[]): MeetingTask[] => rows.map((t) => ({ ...t, done: !!t.done }))
  const tasksOf = (id: string) => asTasks(all(`${TASKS} WHERE mt.meeting_id = ? ORDER BY mt.rowid`, id))
  /** What earlier meetings of the room left to do. */
  const pendingOf = (channelId: string) => asTasks(all(`${TASKS} JOIN meetings m ON m.id = mt.meeting_id
    WHERE m.channel_id = ? AND m.ended IS NOT NULL AND t.done IS NULL ORDER BY m.started DESC, mt.rowid LIMIT 20`, channelId))
  const decisionsOf = (id: string) => all<Decision>('SELECT id, meeting_id meetingId, text, why, discarded, created, user_id userId FROM decisions WHERE meeting_id = ? ORDER BY rowid', id)

  /** The most voted, if it is only one, is what was decided. */
  function closePoll(poll: Poll, m: Row) {
    const counts = poll.options.map((_, i) => Object.values(poll.votes).filter((v) => v === i).length), most = Math.max(...counts)
    const first = most ? counts.filter((n) => n === most) : []
    run('UPDATE polls SET closed = 1 WHERE id = ?', poll.id)
    if (first.length !== 1) return
    const winner = counts.indexOf(most), total = counts.reduce((a, b) => a + b)
    addDecision(m.id, poll.userId, { text: `${poll.question} ${poll.options[winner]}`, why: `Votación: ${most} de ${total} ${total === 1 ? 'voto' : 'votos'}`, discarded: poll.options.filter((_, i) => i !== winner).join(', ') })
  }

  /** A template that writes on the whiteboard, if it is empty. */
  const prepareBoard = (channelId: string, template: TemplateId) => {
    if (template !== 'retro' || one('SELECT 1 FROM board_elements WHERE channel_id = ? AND deleted = 0', channelId)) return
    const elements = stickies(['Qué salió bien', 'Qué nos costó', 'Qué probamos ahora'])
    for (const e of elements) run('INSERT INTO board_elements VALUES (?,?,?,?,0,NULL,?,?)', channelId, e.id, e.version, e.versionNonce, JSON.stringify(e), Date.now())
    toBoard(channelId, { t: 'board', channelId, elements })
  }

  // ---- reading them ----
  const READS = `m.ended IS NOT NULL AND CASE WHEN m.channel_id IS NULL
    THEN EXISTS (SELECT 1 FROM meeting_people p WHERE p.meeting_id = m.id AND p.user_id = ? AND p.attended = 1) ELSE ${SEES} END`
  const titleOf = (m: Pick<Row, 'title' | 'template' | 'place'>) => m.title || (m.template ? TEMPLATES[m.template].name : `Reunión en ${m.place}`)
  /** The ones this person can read, newest first. `where` narrows them. */
  const briefs = (userId: string, where: string, ...args: (string | number)[]) =>
    all<Row & { decisions: number; tasks: number; mine: number; attended: number | null; seen: number | null }>(`SELECT m.*, me.attended, me.seen,
      (SELECT count(*) FROM decisions d WHERE d.meeting_id = m.id) decisions, (SELECT count(*) FROM meeting_tasks t WHERE t.meeting_id = m.id) tasks,
      (SELECT count(*) FROM meeting_tasks mt JOIN tasks t ON t.id = mt.task_id WHERE mt.meeting_id = m.id AND t.user_id = ? AND t.done IS NULL) mine
      FROM meetings m LEFT JOIN channels c ON c.id = m.channel_id LEFT JOIN meeting_people me ON me.meeting_id = m.id AND me.user_id = ?
      WHERE ${READS} AND ${where}`, userId, userId, userId, userId, ...args).map((m): MeetingBrief => ({
      id: m.id, channelId: m.channel_id, place: m.place, title: titleOf(m), started: m.started, ended: m.ended!,
      people: attendees(m.id).map((p) => p.id), decisions: m.decisions, tasks: m.tasks, mine: m.mine, attended: !!m.attended, seen: !!m.seen,
    }))
  /** One that this person can read. */
  const readable = (userId: string, id: string) => {
    const m = byId(id)
    return m && (m.channel_id ? channelFor(userId, m.channel_id) : attended(id, userId)) ? m : undefined
  }

  const close = () => { stopped = true; for (const t of emptied.values()) clearTimeout(t); emptied.clear() }
  return {
    byId, running, ensure, finish, watch, close, changed, saved, attendees, attended, notesOf, cardsOf, liveOf, pollOf, pendingOf, tasksOf, decisionsOf,
    addDecision, addTask, give, closePoll, prepareBoard, transcribed, summed, briefs, readable, titleOf, READS,
  }
}
export type Meetings = ReturnType<typeof createMeetings>
