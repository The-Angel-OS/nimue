'use client'

/**
 * switchboard.ts — Microsoft Access / ADHB-style data-driven Switchboard table.
 *
 * Persists `switchboard_items` in Nimue's native SQLite database via
 * `@capacitor-community/sqlite` on Android/iOS (with seamless `idbCache` /
 * `localStorage` backing for instant first-paint & web preview).
 *
 * Every menu surface (`home`, `settings`, etc.) queries this single table so
 * multiple panes reuse the exact same `<SwitchboardMenu />` control.
 */
import { Capacitor } from '@capacitor/core'
import { idbGet, idbSet } from './idbCache'

export type SwitchboardPane = 'home' | 'settings' | 'hidden'

export interface SwitchboardItem {
  id: string
  switchboardId: SwitchboardPane
  itemNumber: number
  itemText: string
  command: number // 1 = route, 2 = switchboard
  argument: string
  accent: string
  span: 'full' | 'half'
  visible: boolean
}

const DB_NAME = 'nimue_switchboard'
const CACHE_KEY = 'nimue.switchboard.items.v1'

export const DEFAULT_SWITCHBOARD_ITEMS: SwitchboardItem[] = [
  // ── HOME SWITCHBOARD ───────────────────────────────────────────────────────
  {
    id: 'home-spaces',
    switchboardId: 'home',
    itemNumber: 1,
    itemText: 'SPACES',
    command: 1,
    argument: '/browse',
    accent: 'var(--lcars-amber)',
    span: 'full',
    visible: true,
  },
  {
    id: 'home-leo',
    switchboardId: 'home',
    itemNumber: 2,
    itemText: 'TALK TO LEO',
    command: 1,
    argument: '/leo',
    accent: 'var(--lcars-peach)',
    span: 'full',
    visible: true,
  },
  {
    id: 'home-posts',
    switchboardId: 'home',
    itemNumber: 3,
    itemText: 'POSTS & VIDEOS',
    command: 1,
    argument: '/posts',
    accent: 'var(--lcars-lavender)',
    span: 'half',
    visible: true,
  },
  {
    id: 'home-media',
    switchboardId: 'home',
    itemNumber: 4,
    itemText: 'MEDIA GALLERY',
    command: 1,
    argument: '/media',
    accent: 'var(--lcars-blue)',
    span: 'half',
    visible: true,
  },
  {
    id: 'home-works',
    switchboardId: 'home',
    itemNumber: 5,
    itemText: 'THE LIBRARY',
    command: 1,
    argument: '/works',
    accent: 'var(--lcars-green)',
    span: 'half',
    visible: true,
  },
  {
    id: 'home-portals',
    switchboardId: 'home',
    itemNumber: 6,
    itemText: 'MY PORTALS',
    command: 1,
    argument: '/portals',
    accent: 'var(--lcars-blue)',
    span: 'half',
    visible: true,
  },
  {
    id: 'home-circle',
    switchboardId: 'home',
    itemNumber: 7,
    itemText: 'CIRCLE & TEAM',
    command: 1,
    argument: '/circle',
    accent: 'var(--lcars-green)',
    span: 'half',
    visible: true,
  },
  {
    id: 'home-settings',
    switchboardId: 'home',
    itemNumber: 8,
    itemText: '⚙ SETTINGS',
    command: 2,
    argument: '/settings',
    accent: 'var(--lcars-blue)',
    span: 'full',
    visible: true,
  },

  // ── SETTINGS SWITCHBOARD ───────────────────────────────────────────────────
  {
    id: 'set-camera-sync',
    switchboardId: 'settings',
    itemNumber: 1,
    itemText: '📷 SNAP & CAMERA SYNC',
    command: 1,
    argument: '/camera-sync',
    accent: 'var(--lcars-green)',
    span: 'full',
    visible: true,
  },
  {
    id: 'set-create-portal',
    switchboardId: 'settings',
    itemNumber: 2,
    itemText: '🚀 + CREATE PORTAL',
    command: 1,
    argument: '/start',
    accent: 'var(--lcars-amber)',
    span: 'full',
    visible: true,
  },
  {
    id: 'set-activity',
    switchboardId: 'settings',
    itemNumber: 3,
    itemText: '📜 ACTIVITY LOG',
    command: 1,
    argument: '/activity',
    accent: 'var(--lcars-blue)',
    span: 'half',
    visible: true,
  },
  {
    id: 'set-account',
    switchboardId: 'settings',
    itemNumber: 4,
    itemText: '👤 ACCOUNT',
    command: 1,
    argument: '/login',
    accent: 'var(--lcars-lavender)',
    span: 'half',
    visible: true,
  },
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sqliteDbPromise: Promise<any | null> | null = null

async function getNativeSqliteDb() {
  if (!Capacitor.isNativePlatform()) return null
  if (_sqliteDbPromise) return _sqliteDbPromise
  _sqliteDbPromise = (async () => {
    try {
      const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite')
      const sqlite = new SQLiteConnection(CapacitorSQLite)
      const ret = await sqlite.checkConnectionsConsistency()
      const isConn = (await sqlite.isConnection(DB_NAME, false)).result
      const db =
        ret.result && isConn
          ? await sqlite.retrieveConnection(DB_NAME, false)
          : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false)
      await db.open()
      await db.execute(`
        CREATE TABLE IF NOT EXISTS switchboard_items (
          id TEXT PRIMARY KEY,
          switchboard_id TEXT NOT NULL,
          item_number INTEGER NOT NULL,
          item_text TEXT NOT NULL,
          command INTEGER NOT NULL DEFAULT 1,
          argument TEXT NOT NULL,
          accent TEXT NOT NULL DEFAULT 'var(--lcars-blue)',
          span TEXT NOT NULL DEFAULT 'half',
          visible INTEGER NOT NULL DEFAULT 1
        );
      `)
      const countRes = await db.query('SELECT COUNT(*) AS n FROM switchboard_items;')
      const n = Number(countRes.values?.[0]?.n || 0)
      if (n === 0) {
        for (const row of DEFAULT_SWITCHBOARD_ITEMS) {
          await db.run(
            `INSERT OR REPLACE INTO switchboard_items
              (id, switchboard_id, item_number, item_text, command, argument, accent, span, visible)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
            [
              row.id,
              row.switchboardId,
              row.itemNumber,
              row.itemText,
              row.command,
              row.argument,
              row.accent,
              row.span,
              row.visible ? 1 : 0,
            ],
          )
        }
      }
      return db
    } catch {
      return null
    }
  })()
  return _sqliteDbPromise
}

async function readAllFromFallback(): Promise<SwitchboardItem[]> {
  const fromIdb = await idbGet<SwitchboardItem[]>(CACHE_KEY).catch(() => null)
  if (Array.isArray(fromIdb) && fromIdb.length > 0) return fromIdb
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as SwitchboardItem[]
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_SWITCHBOARD_ITEMS.map((r) => ({ ...r }))
}

async function writeAllToFallback(items: SwitchboardItem[]): Promise<void> {
  await idbSet(CACHE_KEY, items).catch(() => {})
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(items))
  } catch {
    /* ignore */
  }
}

export async function listAllSwitchboardItems(): Promise<SwitchboardItem[]> {
  const db = await getNativeSqliteDb()
  if (db) {
    try {
      const res = await db.query(
        'SELECT id, switchboard_id, item_number, item_text, command, argument, accent, span, visible FROM switchboard_items ORDER BY switchboard_id ASC, item_number ASC;',
      )
      const rows = (res.values || []).map((r: Record<string, unknown>): SwitchboardItem => ({
        id: String(r.id),
        switchboardId: (String(r.switchboard_id) as SwitchboardPane) || 'home',
        itemNumber: Number(r.item_number || 0),
        itemText: String(r.item_text || ''),
        command: Number(r.command || 1),
        argument: String(r.argument || '/'),
        accent: String(r.accent || 'var(--lcars-blue)'),
        span: r.span === 'full' ? 'full' : 'half',
        visible: Number(r.visible ?? 1) === 1,
      }))
      if (rows.length > 0) {
        void writeAllToFallback(rows)
        return rows
      }
    } catch {
      /* fall through to fallback */
    }
  }
  return readAllFromFallback()
}

export async function listSwitchboardPane(pane: 'home' | 'settings'): Promise<SwitchboardItem[]> {
  const all = await listAllSwitchboardItems()
  return all
    .filter((i) => i.switchboardId === pane && i.visible)
    .sort((a, b) => a.itemNumber - b.itemNumber)
}

export async function saveAllSwitchboardItems(items: SwitchboardItem[]): Promise<void> {
  await writeAllToFallback(items)
  const db = await getNativeSqliteDb()
  if (db) {
    try {
      await db.execute('DELETE FROM switchboard_items;')
      for (const row of items) {
        await db.run(
          `INSERT OR REPLACE INTO switchboard_items
            (id, switchboard_id, item_number, item_text, command, argument, accent, span, visible)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            row.id,
            row.switchboardId,
            row.itemNumber,
            row.itemText,
            row.command,
            row.argument,
            row.accent,
            row.span,
            row.visible ? 1 : 0,
          ],
        )
      }
    } catch {
      /* fallback already updated */
    }
  }
}

export async function resetSwitchboardDefaults(): Promise<SwitchboardItem[]> {
  const fresh = DEFAULT_SWITCHBOARD_ITEMS.map((r) => ({ ...r }))
  await saveAllSwitchboardItems(fresh)
  return fresh
}
