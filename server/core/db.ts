import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

// Append only: a released migration is never edited. `user_version` counts the ones applied.
export const migrations: string[] = [
  // 1. The first schema. IF NOT EXISTS adopts databases created before migrations existed.
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
     password TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0,
     disabled INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS sessions (
     hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS invites (
     code TEXT PRIMARY KEY, uses_left INTEGER NOT NULL, expires INTEGER NOT NULL,
     admin INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS channels (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('text','voice')),
     created INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS files (
     id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
     name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS messages (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), text TEXT NOT NULL,
     file_id TEXT UNIQUE REFERENCES files(id), created INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS messages_by_channel ON messages(channel_id, id);`,
  // 2. Categories, teams (roles), private channels, room limits and temporary rooms.
  `CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL);
   ALTER TABLE channels ADD COLUMN category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;
   ALTER TABLE channels ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE channels ADD COLUMN private INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE channels ADD COLUMN max_people INTEGER NOT NULL DEFAULT 100;
   ALTER TABLE channels ADD COLUMN max_screens INTEGER NOT NULL DEFAULT 3;
   ALTER TABLE channels ADD COLUMN temporary INTEGER NOT NULL DEFAULT 0;
   UPDATE channels SET position = (SELECT count(*) FROM channels c WHERE c.created < channels.created);
   CREATE TABLE roles (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
   CREATE TABLE user_roles (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE, PRIMARY KEY (user_id, role_id));
   CREATE TABLE channel_roles (
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
     role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE, PRIMARY KEY (channel_id, role_id));`,
  // 3. Editing, replies, reactions, mentions, unread marks and private messages.
  `ALTER TABLE channels ADD COLUMN direct INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE messages ADD COLUMN edited INTEGER;
   ALTER TABLE messages ADD COLUMN reply_to INTEGER;
   CREATE TABLE channel_members (
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), PRIMARY KEY (channel_id, user_id));
   CREATE TABLE reactions (
     message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), emoji TEXT NOT NULL, PRIMARY KEY (message_id, user_id, emoji));
   CREATE TABLE mentions (
     message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), PRIMARY KEY (message_id, user_id));
   CREATE TABLE reads (
     user_id TEXT NOT NULL REFERENCES users(id),
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
     last_id INTEGER NOT NULL, PRIMARY KEY (user_id, channel_id));
   -- What was there before counts as read.
   INSERT INTO reads SELECT u.id, m.channel_id, max(m.id) FROM users u, messages m GROUP BY u.id, m.channel_id;`,
  // 4. Profiles, password recovery, two-step verification and the administrators' log.
  `ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN avatar INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE users ADD COLUMN totp TEXT;
   ALTER TABLE users ADD COLUMN totp_pending TEXT;
   ALTER TABLE users ADD COLUMN totp_used INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE backup_codes (user_id TEXT NOT NULL REFERENCES users(id), hash TEXT NOT NULL, PRIMARY KEY (user_id, hash));
   CREATE TABLE resets (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
   CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT NOT NULL REFERENCES users(id),
     action TEXT NOT NULL, target TEXT NOT NULL, created INTEGER NOT NULL);`,
  // 5. Roles inside a team ("positions" in the code, where `roles` already means teams).
  `CREATE TABLE positions (
     id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, manages INTEGER NOT NULL DEFAULT 0);
   ALTER TABLE user_roles ADD COLUMN position_id TEXT REFERENCES positions(id) ON DELETE SET NULL;`,
  // 6. Whether you are available, beside the message each person writes.
  `ALTER TABLE users ADD COLUMN availability TEXT NOT NULL DEFAULT 'available';`,
  // 7. One server per installation.
  `CREATE TABLE server_profile (
     id INTEGER PRIMARY KEY CHECK(id = 1), name TEXT NOT NULL, photo BLOB, revision INTEGER NOT NULL DEFAULT 0);
   INSERT INTO server_profile(id, name) VALUES (1, 'useCord');`,
  // 8. A banner and two colors for each person's profile card.
  `ALTER TABLE users ADD COLUMN banner INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE users ADD COLUMN color TEXT;
   ALTER TABLE users ADD COLUMN accent TEXT;`,
  // 9. The soundboard. The audio is small and goes here, so the backups already include it.
  `CREATE TABLE sounds (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL,
     user_id TEXT NOT NULL REFERENCES users(id), data BLOB NOT NULL, created INTEGER NOT NULL);`,
  // 10. How the name is drawn on the profile card, and what surrounds the photo there.
  `ALTER TABLE users ADD COLUMN lettering TEXT NOT NULL DEFAULT 'normal';
   ALTER TABLE users ADD COLUMN frame TEXT NOT NULL DEFAULT 'none';`,
  // 11. The look of the whole server.
  `ALTER TABLE server_profile ADD COLUMN theme TEXT NOT NULL DEFAULT 'classic';`,
  // 12. Existing local accounts can still sign in without an email.
  `ALTER TABLE users ADD COLUMN email TEXT COLLATE NOCASE;
   ALTER TABLE users ADD COLUMN google_sub TEXT;
   CREATE UNIQUE INDEX users_google ON users(google_sub);
   CREATE UNIQUE INDEX users_email ON users(email);`,
  // 13. A whiteboard for each channel. One row per drawn element, so a change only writes what changed.
  `CREATE TABLE board_elements (
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE, id TEXT NOT NULL,
     version INTEGER NOT NULL, nonce INTEGER NOT NULL, deleted INTEGER NOT NULL,
     image TEXT, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (channel_id, id));
   CREATE TABLE board_images (
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE, id TEXT NOT NULL,
     file_id TEXT NOT NULL UNIQUE REFERENCES files(id), created INTEGER NOT NULL, PRIMARY KEY (channel_id, id));`,
  // 14. Super reactions.
  `ALTER TABLE reactions ADD COLUMN super INTEGER NOT NULL DEFAULT 0;`,
  // 15. Pinned messages: when, and by whom.
  `ALTER TABLE messages ADD COLUMN pinned INTEGER;
   ALTER TABLE messages ADD COLUMN pinned_by TEXT REFERENCES users(id);
   CREATE INDEX messages_pinned ON messages(channel_id, pinned) WHERE pinned IS NOT NULL;`,
  // 16. Notices with the app closed: the server's keys, and one subscription per session, which goes with it.
  `CREATE TABLE push_keys (id INTEGER PRIMARY KEY CHECK (id = 1), public TEXT NOT NULL, private TEXT NOT NULL);
   CREATE TABLE push_subscriptions (
     session TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE,
     endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, preview INTEGER NOT NULL);`,
  // 17. Forwarded messages: who wrote the original.
  `ALTER TABLE messages ADD COLUMN forwarded_from TEXT REFERENCES users(id);`,
  // 18. Channels each person has silenced.
  `CREATE TABLE muted_channels (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE, PRIMARY KEY (user_id, channel_id));`,
  // 19. Several files in one message. `messages.file_id` stays unused: SQLite can't drop a UNIQUE column.
  `CREATE TABLE message_files (
     message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
     file_id TEXT NOT NULL UNIQUE REFERENCES files(id), position INTEGER NOT NULL,
     PRIMARY KEY (message_id, position));
   INSERT INTO message_files SELECT id, file_id, 0 FROM messages WHERE file_id IS NOT NULL;
   UPDATE messages SET file_id = NULL;`,
  // 20. Private groups: conversations (`direct`) of several people. `name` is the one given to them, or ''; `max_people` 0 is no limit.
  `ALTER TABLE channels ADD COLUMN grouped INTEGER NOT NULL DEFAULT 0;`,
  // 21. Transcripts of calls being taken. Once finished they become a message with a file, and leave these tables.
  `CREATE TABLE transcripts (id TEXT PRIMARY KEY, channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), started INTEGER NOT NULL, ended INTEGER);
   CREATE TABLE transcript_lines (transcript_id TEXT NOT NULL REFERENCES transcripts(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL, text TEXT NOT NULL);
   CREATE INDEX transcript_lines_of ON transcript_lines (transcript_id, at);`,
  // Moments someone marked as important while a call was being transcribed.
  `CREATE TABLE transcript_marks (transcript_id TEXT NOT NULL REFERENCES transcripts(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL);`,
  // The summary of a finished transcript. It goes when its file does.
  `CREATE TABLE summaries (file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), body TEXT NOT NULL, created INTEGER NOT NULL);`,
  // Version 2 brings its own look. Whoever had chosen another theme keeps it; the old default can be chosen again.
  `UPDATE server_profile SET theme = 'oficina' WHERE theme = 'classic';`,
  // What people ask each other for, and what each one has to do. `due` is a day, as text.
  `CREATE TABLE requests (
     id TEXT PRIMARY KEY, kind TEXT NOT NULL, from_id TEXT NOT NULL REFERENCES users(id), to_id TEXT NOT NULL REFERENCES users(id),
     text TEXT NOT NULL, link TEXT, status TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, later INTEGER);
   CREATE INDEX requests_from ON requests(from_id, status);
   CREATE INDEX requests_to ON requests(to_id, status);
   CREATE TABLE request_replies (
     id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id), text TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE INDEX request_replies_of ON request_replies(request_id);
   CREATE TABLE tasks (
     id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), created_by TEXT NOT NULL REFERENCES users(id),
     text TEXT NOT NULL, due TEXT, created INTEGER NOT NULL, done INTEGER);
   CREATE INDEX tasks_of ON tasks(user_id, done);`,
  // What each one did in a day (`did` is a list, as JSON), and until when they are not to be interrupted.
  `CREATE TABLE reports (
     user_id TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL, did TEXT NOT NULL, next TEXT NOT NULL, blocked TEXT NOT NULL,
     created INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (day, user_id)) WITHOUT ROWID;
   CREATE INDEX tasks_due ON tasks(due) WHERE done IS NULL;
   ALTER TABLE users ADD COLUMN focus_until INTEGER;`,
  // What a channel is for, who writes in it, who confirmed each announcement, and the room that a call to everyone opened.
  `ALTER TABLE channels ADD COLUMN purpose TEXT NOT NULL DEFAULT '';
   ALTER TABLE channels ADD COLUMN mode TEXT NOT NULL DEFAULT 'open';
   ALTER TABLE messages ADD COLUMN call_id TEXT;
   CREATE INDEX messages_call ON messages(call_id) WHERE call_id IS NOT NULL;
   CREATE TABLE acks (
     message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id),
     created INTEGER NOT NULL, PRIMARY KEY (message_id, user_id)) WITHOUT ROWID;`,
  // When someone last tried to talk about it.
  `ALTER TABLE requests ADD COLUMN called INTEGER;`,
  // Meetings: one from the first people in a room until the last one leaves. If its room goes, those who were there keep it.
  // `board` is a copy, as JSON. Notes and cards belong to the room, and stay in it.
  `CREATE TABLE meetings (
     id TEXT PRIMARY KEY, channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL, place TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
     template TEXT, template_at INTEGER, topic INTEGER NOT NULL DEFAULT 0, timer_ends INTEGER, timer_total INTEGER,
     started INTEGER NOT NULL, ended INTEGER, summary TEXT, notes TEXT NOT NULL DEFAULT '', board TEXT, sent INTEGER);
   CREATE INDEX meetings_of ON meetings(channel_id, started);
   CREATE INDEX meetings_ended ON meetings(ended);
   CREATE UNIQUE INDEX meetings_live ON meetings(channel_id) WHERE ended IS NULL;
   CREATE TABLE meeting_people (
     meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id),
     attended INTEGER NOT NULL, seen INTEGER, PRIMARY KEY (meeting_id, user_id)) WITHOUT ROWID;
   CREATE TABLE meeting_files (
     file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE, meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE);
   CREATE INDEX meeting_files_of ON meeting_files(meeting_id);
   CREATE TABLE meeting_tasks (
     id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE, text TEXT NOT NULL,
     task_id TEXT UNIQUE REFERENCES tasks(id) ON DELETE CASCADE);
   CREATE INDEX meeting_tasks_of ON meeting_tasks(meeting_id);
   CREATE TABLE decisions (
     id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id),
     text TEXT NOT NULL, why TEXT NOT NULL, discarded TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE INDEX decisions_of ON decisions(meeting_id);
   CREATE TABLE polls (
     id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id),
     question TEXT NOT NULL, options TEXT NOT NULL, closed INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX polls_of ON polls(meeting_id);
   CREATE TABLE poll_votes (
     poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id),
     option INTEGER NOT NULL, PRIMARY KEY (poll_id, user_id)) WITHOUT ROWID;
   CREATE TABLE notes (channel_id TEXT PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE, text TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL);
   CREATE TABLE cards (
     id TEXT PRIMARY KEY, channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE, text TEXT NOT NULL,
     col TEXT NOT NULL, position INTEGER NOT NULL, updated INTEGER NOT NULL);
   CREATE INDEX cards_of ON cards(channel_id, position);`,
  // Who invites, to say it to who opens the link.
  'ALTER TABLE invites ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE SET NULL',
]

export function migrate(db: DatabaseSync, steps: string[] = migrations) {
  const { user_version: at } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  if (at > steps.length) throw new Error('La base de datos es de una versión más nueva de la aplicación.')
  for (let i = at; i < steps.length; i++) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(steps[i]!)
      db.exec(`PRAGMA user_version = ${i + 1}`)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
}

export function openDb(path: string) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  migrate(db)
  // For searching: "Reunión" is found by "reunion".
  db.function('fold', { deterministic: true }, (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase())
  return {
    one: <T>(sql: string, ...args: SQLInputValue[]) => db.prepare(sql).get(...args) as T | undefined,
    all: <T>(sql: string, ...args: SQLInputValue[]) => db.prepare(sql).all(...args) as T[],
    run: (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).run(...args),
    /** All or nothing, and a single write to disk. `work` can't be async. */
    together: <T>(work: () => T) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = work()
        db.exec('COMMIT')
        return result
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    close: () => db.close(),
  }
}

export type Db = ReturnType<typeof openDb>
