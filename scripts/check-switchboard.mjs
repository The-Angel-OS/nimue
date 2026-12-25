// Run with Node 22.13 or later. Mirror the Android plugin's line comment handling.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const source = readFileSync(new URL('../src/lib/switchboard.ts', import.meta.url), 'utf8')
const ddl = source.match(/CREATE TABLE IF NOT EXISTS switchboard_items[\s\S]*?\);/)?.[0]
const insert = source.match(/INSERT OR REPLACE INTO switchboard_items[\s\S]*?;/)?.[0]
assert.ok(ddl && insert)
const db = new DatabaseSync(':memory:')
const compiled = ddl.split('\n').map(line => line.split('--')[0]).join('\n')
db.exec(compiled)
const pin = ['pin-1', 'home', 7, 'Home', 1, '/', 'var(--lcars-blue)', 'half', 1]
db.prepare(insert).run(...pin)
db.exec(compiled)
assert.deepEqual(Object.values(db.prepare('SELECT * FROM switchboard_items').get()), pin)
db.close()
console.log('Switchboard schema and bound pin survived Android comment handling and reopen.')
