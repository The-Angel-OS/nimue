/**
 * messageLog.ts — Nimue's adapter for the shared @angel-os/brain MessageLog.
 *
 * Binds the portable MessageLog primitive to Nimue's substrate:
 *   - LogStore  → Drizzle(SQLite) on-device; Capacitor Preferences fallback on web/dev
 *   - Submitter → apiFetch → Core (enterprise-aware, JWT-authed)
 *   - policy    → Nimue's triage policy (which local signals graduate to Core)
 *
 * Every local signal Nimue perceives (trips, voice utterances, alerts) goes
 * through getNimueMessageLog().log(signal): persisted on-device FIRST, triaged,
 * and graduated UP to Core only when worthy — exactly once, with an offline-retry
 * outbox (flushFailed). This is the tricorder's record + the graduation gate.
 *
 * @see @angel-os/brain (MessageLog / LogStore / Submitter / triage)
 * @see src/lib/db/client.ts (the on-device Drizzle handle)
 */
import { Preferences } from '@capacitor/preferences'
import {
  MessageLog,
  type LogStore,
  type LogEntry,
  type Submitter,
} from './spine/messageLog'
import type { TriagePolicy } from './spine/triage'
import { eq, desc } from 'drizzle-orm'
import { apiFetch } from './payload-client'
import { getDrizzle } from './db/client'
import { messageLog, type MessageLogRow } from './db/schema'

// ── Drizzle (on-device) LogStore ──────────────────────────────────────────────

function rowToEntry(r: MessageLogRow): LogEntry {
  return {
    id: r.signalId,
    ts: r.ts,
    type: r.type,
    source: r.source,
    status: r.status as LogEntry['status'],
    score: r.score,
    reason: r.reason,
    submittedRef: r.submittedRef ?? undefined,
    error: r.error ?? undefined,
    payload: r.payload ? safeParse(r.payload) : null,
  }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return s
  }
}

class DrizzleLogStore implements LogStore {
  async append(entry: LogEntry): Promise<void> {
    const db = await getDrizzle()
    if (!db) throw new Error('sqlite-unavailable')
    await db.insert(messageLog).values({
      signalId: entry.id,
      ts: entry.ts,
      type: entry.type,
      source: entry.source,
      status: entry.status,
      score: entry.score,
      reason: entry.reason,
      submittedRef: entry.submittedRef ?? null,
      error: entry.error ?? null,
      payload: entry.payload != null ? JSON.stringify(entry.payload) : null,
    })
  }

  async list(limit = 100): Promise<LogEntry[]> {
    const db = await getDrizzle()
    if (!db) throw new Error('sqlite-unavailable')
    const rows = await db.select().from(messageLog).orderBy(desc(messageLog.ts)).limit(limit)
    return rows.map(rowToEntry)
  }

  async get(id: string): Promise<LogEntry | null> {
    const db = await getDrizzle()
    if (!db) throw new Error('sqlite-unavailable')
    const rows = await db.select().from(messageLog).where(eq(messageLog.signalId, id)).limit(1)
    return rows[0] ? rowToEntry(rows[0]) : null
  }

  async update(id: string, patch: Partial<LogEntry>): Promise<void> {
    const db = await getDrizzle()
    if (!db) throw new Error('sqlite-unavailable')
    await db
      .update(messageLog)
      .set({
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.submittedRef !== undefined ? { submittedRef: patch.submittedRef ?? null } : {}),
        ...(patch.error !== undefined ? { error: patch.error ?? null } : {}),
        ...(patch.score !== undefined ? { score: patch.score } : {}),
        ...(patch.reason !== undefined ? { reason: patch.reason } : {}),
      })
      .where(eq(messageLog.signalId, id))
  }
}

// ── Preferences fallback LogStore (web/dev, or if SQLite won't open) ───────────
//
// A single JSON blob keyed in Preferences. Bounded; newest-first list. Good
// enough for dev + a safety net so the app never crashes when SQLite is absent.

const PREFS_KEY = 'nimue.messagelog'
const PREFS_CAP = 500

class PreferencesLogStore implements LogStore {
  private async readAll(): Promise<LogEntry[]> {
    try {
      const { value } = await Preferences.get({ key: PREFS_KEY })
      return value ? (JSON.parse(value) as LogEntry[]) : []
    } catch {
      return []
    }
  }
  private async writeAll(rows: LogEntry[]): Promise<void> {
    try {
      const trimmed = rows.slice(-PREFS_CAP)
      await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(trimmed) })
    } catch {
      /* best-effort */
    }
  }
  async append(entry: LogEntry): Promise<void> {
    const rows = await this.readAll()
    rows.push(entry)
    await this.writeAll(rows)
  }
  async list(limit = 100): Promise<LogEntry[]> {
    const rows = await this.readAll()
    return rows.slice(-limit).reverse()
  }
  async get(id: string): Promise<LogEntry | null> {
    const rows = await this.readAll()
    return rows.find((r) => r.id === id) ?? null
  }
  async update(id: string, patch: Partial<LogEntry>): Promise<void> {
    const rows = await this.readAll()
    const row = rows.find((r) => r.id === id)
    if (row) {
      Object.assign(row, patch)
      await this.writeAll(rows)
    }
  }
}

/**
 * Store that prefers Drizzle(SQLite) and transparently falls back to Preferences
 * when SQLite is unavailable (web/dev) or any op throws. This keeps the device
 * path fast/structured while never crashing off-device.
 */
class ResilientLogStore implements LogStore {
  private drizzle = new DrizzleLogStore()
  private prefs = new PreferencesLogStore()
  private useDrizzle: boolean | null = null

  private async pick(): Promise<LogStore> {
    if (this.useDrizzle === null) {
      const db = await getDrizzle()
      this.useDrizzle = !!db
    }
    return this.useDrizzle ? this.drizzle : this.prefs
  }
  async append(entry: LogEntry): Promise<void> {
    try {
      return await (await this.pick()).append(entry)
    } catch {
      return this.prefs.append(entry)
    }
  }
  async list(limit?: number): Promise<LogEntry[]> {
    try {
      return await (await this.pick()).list(limit)
    } catch {
      return this.prefs.list(limit)
    }
  }
  async get(id: string): Promise<LogEntry | null> {
    try {
      return await (await this.pick()).get(id)
    } catch {
      return this.prefs.get(id)
    }
  }
  async update(id: string, patch: Partial<LogEntry>): Promise<void> {
    try {
      return await (await this.pick()).update(id, patch)
    } catch {
      return this.prefs.update(id, patch)
    }
  }
}

// ── Submitter → Core ──────────────────────────────────────────────────────────
//
// Graduates a worthy signal UP to Core. Default path posts a system message to
// the signal's target channel via /api/chat/send (the same shape Merlin uses).
// Trip reports and other typed signals can specialize this later.

interface NimueSignalPayload {
  spaceId?: string | number
  channel?: string
  text?: string
  [k: string]: unknown
}

class CoreSubmitter implements Submitter {
  async push(entry: LogEntry): Promise<{ ok: boolean; ref?: string; error?: string }> {
    const p = (entry.payload ?? {}) as NimueSignalPayload
    // Without a target channel we can't post yet — settle as a no-op success so
    // the row doesn't churn the retry outbox. (Typed submitters land later.)
    if (!p.spaceId || !p.channel) return { ok: true, ref: undefined }

    const text = p.text || `${entry.type} (score ${entry.score.toFixed(2)})`
    try {
      const res = await apiFetch('/api/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          space: p.spaceId,
          channel: p.channel,
          content: { text },
          messageType: 'system',
        }),
      })
      if (!res.ok) return { ok: false, error: `chat/send ${res.status}` }
      const data = (await res.json().catch(() => ({}))) as { doc?: { id?: unknown }; id?: unknown }
      const ref = data?.doc?.id ?? data?.id
      return { ok: true, ref: ref != null ? String(ref) : undefined }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }
}

// ── Nimue triage policy ───────────────────────────────────────────────────────
//
// Which local signals are worth graduating to Core. Trips that complete are high
// signal; raw GPS samples are held locally (the tricorder logs everything, but
// only the trip SUMMARY graduates). Tunable as sensors grow.

const NIMUE_POLICY: TriagePolicy = {
  threshold: 0.6,
  maxPerWindow: 10,
  budgetOverrideScore: 0.95,
  rules: [
    { type: 'trip.completed', weight: 1, reason: 'completed trip → report' },
    { type: 'alert.posted', weight: 1, reason: 'channel alert' },
    // Raw GPS samples: logged locally, NOT graduated (held). Below threshold.
    { type: 'gps.sample', weight: 0.1, reason: 'routine sample (held locally)' },
    { type: 'voice.utterance', weight: 0.7, reason: 'voice command' },
  ],
}

let singleton: MessageLog | null = null

/**
 * The process-wide Nimue MessageLog. Drizzle(SQLite) on-device, Preferences
 * fallback elsewhere; graduates worthy signals to Core via apiFetch.
 */
export function getNimueMessageLog(): MessageLog {
  if (singleton) return singleton
  singleton = new MessageLog({
    store: new ResilientLogStore(),
    submitter: new CoreSubmitter(),
    policy: NIMUE_POLICY,
  })
  return singleton
}

/** Convenience producer: log a local signal as 'nimue'. Never throws. */
export async function logSignal(signal: { type: string; payload: unknown; id?: string }): Promise<void> {
  try {
    await getNimueMessageLog().log({ type: signal.type, source: 'nimue', payload: signal.payload, id: signal.id })
  } catch (e) {
    if (typeof console !== 'undefined') console.log('[messageLog] log failed:', e instanceof Error ? e.message : e)
  }
}
