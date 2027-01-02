import type { Attached, Message, Unread } from '../../../shared/schema.ts'
import type { Access } from '../../core/access.ts'
import type { Directory } from '../../core/directory.ts'
import type { Db } from '../../core/db.ts'
import { DAY } from '../../core/crypto.ts'
import { pieces } from '../../../shared/code.ts'

/** Messages as everyone reads them, and what each person has pending. */
export function createMessages({ all, run }: Db, { SEES, channelFor }: Access, { members }: Directory) {
  const FIRST_FILE = (message: string) => `(SELECT name FROM message_files JOIN files ON files.id = file_id WHERE message_id = ${message} ORDER BY position LIMIT 1)`
  const MESSAGE = `SELECT m.id, m.channel_id channelId, m.user_id userId, u.name author, m.text, m.created, m.edited,
    m.reply_to replyTo, ru.name replyAuthor, substr(coalesce(nullif(r.text, ''), ${FIRST_FILE('r.id')}), 1, 140) replyText,
    m.pinned, (SELECT name FROM users WHERE id = m.pinned_by) pinnedBy,
    (SELECT name FROM users WHERE id = m.forwarded_from) forwardedFrom, m.call_id callId
    FROM messages m JOIN users u ON u.id = m.user_id
    LEFT JOIN messages r ON r.id = m.reply_to LEFT JOIN users ru ON ru.id = r.user_id`
  /** Adds files, reactions and mentions to rows read with MESSAGE. */
  const complete = (rows: Message[]) => {
    const ids = JSON.stringify(rows.map((m) => m.id))
    const among = 'message_id IN (SELECT value FROM json_each(?))'
    const reactions = all<{ message: number; user: string; emoji: string; super: number }>(
      `SELECT message_id message, user_id user, emoji, super FROM reactions WHERE ${among} ORDER BY rowid`, ids)
    const mentions = all<{ message: number; user: string }>(`SELECT message_id message, user_id user FROM mentions WHERE ${among}`, ids)
    const acks = all<{ message: number; user: string }>(`SELECT message_id message, user_id user FROM acks WHERE ${among}`, ids)
    const files = all<Attached & { message: number }>(
      `SELECT message_id message, f.id, f.name, f.mime, f.size FROM message_files JOIN files f ON f.id = file_id WHERE ${among} ORDER BY position`, ids)
    for (const m of rows) {
      m.files = files.filter((f) => f.message === m.id).map(({ message: _, ...f }) => f)
      const mine = reactions.filter((r) => r.message === m.id)
      m.reactions = [...new Set(mine.map((r) => r.emoji))].map((emoji) => {
        const same = mine.filter((r) => r.emoji === emoji)
        return { emoji, users: same.map((r) => r.user), supers: same.filter((r) => r.super).map((r) => r.user) }
      })
      m.acks = acks.filter((x) => x.message === m.id).map((x) => x.user)
      m.mentions = mentions.filter((x) => x.message === m.id).map((x) => x.user)
    }
    return rows
  }
  const messageById = (id: number | bigint) => complete(all<Message>(`${MESSAGE} WHERE m.id = ?`, id))[0]!

  /** "@name" and "@todos", only for people who can see the channel: a mention must not reveal it. */
  const saveMentions = (messageId: number | bigint, channelId: string, author: string, text: string) => {
    run('DELETE FROM mentions WHERE message_id = ?', messageId)
    // Code is not talking to anyone.
    text = pieces(text).map((p) => (p.kind === 'text' ? p.text : ' ')).join('')
    if (!text.includes('@')) return
    const found = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}_])@${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu')
    const everyone = found('todos').test(text)
    // Longest names first, so "@Ana María" isn't also a mention of "Ana".
    let rest = text
    for (const m of members().sort((a, b) => b.name.length - a.name.length)) {
      const named = found(m.name).test(rest)
      if (named) rest = rest.replace(new RegExp(found(m.name), 'giu'), ' ')
      if ((named || everyone) && m.id !== author && channelFor(m.id, channelId)) run('INSERT INTO mentions VALUES (?,?)', messageId, m.id)
    }
  }
  const unreadFor = (userId: string) => {
    const rows = all<{ channel: string } & Unread>(`SELECT m.channel_id channel, count(*) count,
        count((SELECT 1 FROM mentions x WHERE x.message_id = m.id AND x.user_id = me.id)) mentions
      FROM users me JOIN messages m ON m.user_id != me.id AND m.created >= me.created
      JOIN channels c ON c.id = m.channel_id
      WHERE me.id = ? AND ${SEES} AND m.id > coalesce((SELECT last_id FROM reads r WHERE r.user_id = me.id AND r.channel_id = c.id), 0)
      GROUP BY m.channel_id`, userId, userId)
    return Object.fromEntries(rows.map(({ channel, count, mentions }) => [channel, { count, mentions }]))
  }

  /** What this person was told in the last month, since they joined, and hasn't said they know. */
  const announcementsFor = (userId: string) => complete(all<Message>(`${MESSAGE} JOIN channels c ON c.id = m.channel_id JOIN users me ON me.id = ?
    WHERE c.mode = 'announce' AND ${SEES} AND m.user_id != me.id AND m.created >= max(me.created, ?)
      AND NOT EXISTS (SELECT 1 FROM acks a WHERE a.message_id = m.id AND a.user_id = me.id) ORDER BY m.id LIMIT 50`, userId, userId, Date.now() - 30 * DAY))

  const mutedBy = (userId: string) => all<{ id: string }>('SELECT channel_id id FROM muted_channels WHERE user_id = ?', userId).map((r) => r.id)

  return { MESSAGE, complete, messageById, saveMentions, unreadFor, announcementsFor, mutedBy }
}
