import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { migrate, migrations } from '../server/db.ts'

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
