/**
 * schema.ts — Drizzle schema for Nimue's local SQLite store.
 *
 * Nimue can't run Payload (it's a Capacitor webview client), so its local
 * triaging message log lives in SQLite via @capacitor-community/sqlite, modeled
 * with Drizzle. The `message_log` table mirrors the logical shape of Merlin's
 * Payload `message-log` collection AND the Brain's LogEntry, so the same triage
 * verdict + graduation semantics apply across bodies.
 *
 * NOTE: no geospatial `point` columns here (SQLite has no point type) — the
 * trip-logger stores route geometry as JSON/number columns when it lands.
 */
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core'

export const messageLog = sqliteTable('message_log', {
  /** Stable Brain signal id (dedupe key). */
  signalId: text('signal_id').primaryKey(),
  /** ms epoch. */
  ts: integer('ts').notNull(),
  type: text('type').notNull(),
  source: text('source').notNull().default('nimue'),
  /** held | pending | submitted | failed */
  status: text('status').notNull().default('held'),
  score: real('score').notNull().default(0),
  reason: text('reason').notNull().default(''),
  submittedRef: text('submitted_ref'),
  error: text('error'),
  /** The signal body, JSON-encoded. */
  payload: text('payload'),
})

export type MessageLogRow = typeof messageLog.$inferSelect
export type MessageLogInsert = typeof messageLog.$inferInsert

/**
 * Classic ADHB / Microsoft Access `switchboard_items` table — data-driven menu
 * definitions shared across Home (`home`) and Settings (`settings`) panes so
 * every switchboard reuses the exact same `<SwitchboardMenu />` control.
 */
export const switchboardItems = sqliteTable('switchboard_items', {
  id: text('id').primaryKey(),
  /** Pane identifier: 'home' | 'settings' | 'hidden' */
  switchboardId: text('switchboard_id').notNull(),
  /** Sort order within the switchboard pane. */
  itemNumber: integer('item_number').notNull(),
  /** Visible button text. */
  itemText: text('item_text').notNull(),
  /** 1 = open route, 2 = open switchboard */
  command: integer('command').notNull().default(1),
  /** Target route or channel URL, e.g. '/browse', '/settings', '/camera-sync' */
  argument: text('argument').notNull(),
  /** LCARS accent color token or CSS color */
  accent: text('accent').notNull().default('var(--lcars-blue)'),
  /** 'full' (100% width bar) | 'half' (2-col compact tile) */
  span: text('span').notNull().default('half'),
  /** 1 = visible, 0 = hidden */
  visible: integer('visible').notNull().default(1),
})

export type SwitchboardItemRow = typeof switchboardItems.$inferSelect
export type SwitchboardItemInsert = typeof switchboardItems.$inferInsert
