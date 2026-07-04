/**
 * client.ts — opens Nimue's local SQLite database via @capacitor-community/sqlite
 * and wraps it with Drizzle.
 *
 * Reality: native SQLite only exists ON-DEVICE. On web/dev there's a wasm shim
 * (jeep-sqlite) but it needs a custom element + a served wasm asset; rather than
 * carry that weight, we treat web/dev as "SQLite unavailable" and the MessageLog
 * falls back to a Capacitor Preferences store (see messageLog.ts). So this module
 * returns a Drizzle handle on-device and null everywhere else — callers must
 * handle null and use the fallback.
 *
 * @see schema.ts (the message_log table)
 */
import { Capacitor } from '@capacitor/core'
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { messageLog } from './schema'

const DB_NAME = 'nimue'

const schema = { messageLog }
/** The concrete Drizzle handle type for our schema (inferred, not hand-annotated). */
export type NimueDb = ReturnType<typeof drizzle<typeof schema>>

let cached: { db: NimueDb; raw: SQLiteDBConnection } | null = null
let initTried = false

/** DDL — created idempotently on first open. Mirrors schema.ts. */
const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS message_log (
  signal_id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,
  type TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'nimue',
  status TEXT NOT NULL DEFAULT 'held',
  score REAL NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  submitted_ref TEXT,
  error TEXT,
  payload TEXT
);
CREATE INDEX IF NOT EXISTS idx_message_log_status ON message_log(status);
CREATE INDEX IF NOT EXISTS idx_message_log_ts ON message_log(ts);
`

/**
 * Get (or lazily open) the on-device Drizzle DB. Returns null when SQLite is not
 * available (web/dev), so the caller uses the Preferences fallback. Never throws.
 */
export async function getDrizzle(): Promise<NimueDb | null> {
  if (cached) return cached.db
  if (initTried) return null // already failed once this session — don't thrash
  initTried = true

  // Only attempt on a native platform; web has no native SQLite here.
  if (!Capacitor.isNativePlatform()) return null

  try {
    const sqlite = new SQLiteConnection(CapacitorSQLite)
    const ret = await sqlite.checkConnectionsConsistency().catch(() => ({ result: false }))
    const isConn = (await sqlite.isConnection(DB_NAME, false)).result
    const conn = ret.result && isConn
      ? await sqlite.retrieveConnection(DB_NAME, false)
      : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false)

    await conn.open()
    await conn.execute(CREATE_SQL)

    // Drizzle's sqlite-proxy lets us drive any underlying driver. We map its
    // (sql, params, method) callback onto Capacitor SQLite's query/run.
    const db = drizzle(
      async (sql, params, method) => {
        if (method === 'run') {
          await conn.run(sql, params as never[], false)
          return { rows: [] }
        }
        const res = await conn.query(sql, params as never[])
        const values = (res.values ?? []) as Record<string, unknown>[]
        // sqlite-proxy expects rows as arrays of column values in select order.
        const rows = values.map((r) => Object.values(r))
        return method === 'get' ? { rows: rows[0] ?? [] } : { rows }
      },
      { schema },
    )

    cached = { db, raw: conn }
    return db
  } catch {
    // Native open failed — fall back to Preferences.
    return null
  }
}
