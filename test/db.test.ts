import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { migrate, migrations } from '../server/core/db.ts'

const version = (db: DatabaseSync) => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

test('a database from before migrations keeps its data', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(migrations[0]!) // What the prototype created, with user_version 0.
  db.exec("INSERT INTO channels VALUES ('1', 'general', 'text', 1)")
  migrate(db)
  assert.equal(version(db), migrations.length)
  assert.equal(db.prepare('SELECT count(*) n FROM channels').get()!.n, 1)
  assert.equal(db.prepare('SELECT private FROM channels').get()!.private, 0)
})

test('each step runs once, and a failing one changes nothing', () => {
  const db = new DatabaseSync(':memory:')
  const steps = ['CREATE TABLE a (x)']
  migrate(db, steps)
  migrate(db, steps)
  assert.throws(() => migrate(db, [...steps, 'CREATE TABLE b (x); CREATE TABLE a (x)']))
  assert.equal(version(db), 1)
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name = 'b'").get()!.n, 0)
  assert.throws(() => migrate(db, []), /más nueva/)
})

test('the file of an older message is still its file', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  migrate(db, migrations.slice(0, 18))
  db.exec(`INSERT INTO users (id, name, password, created) VALUES ('u', 'Ana', 'x', 1);
    INSERT INTO channels (id, name, type, created) VALUES ('c', 'general', 'text', 1);
    INSERT INTO files VALUES ('f', 'u', 'plan.txt', 'text/plain', 4);
    INSERT INTO messages (id, channel_id, user_id, text, file_id, created) VALUES (7, 'c', 'u', '', 'f', 1)`)
  migrate(db)
  assert.deepEqual({ ...db.prepare('SELECT * FROM message_files').get() }, { message_id: 7, file_id: 'f', position: 0 })
  db.exec('DELETE FROM messages WHERE id = 7')
  db.exec("DELETE FROM files WHERE id = 'f'") // Nothing else holds on to it.
  assert.equal(db.prepare('SELECT count(*) n FROM message_files').get()!.n, 0)
})
