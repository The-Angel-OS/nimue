/**
 * messageLog.ts — the local triaging message log. "Log everything; graduate only the worthy."
 *
 * This is the missing middle of the Brain: the standing record that every body
 * (Merlin, Nimue, Wear, Core) keeps of the local signals it perceives, the
 * verdict triage() gave each one, and which ones it GRADUATED up the chain.
 *
 * The flow for every signal:
 *   1. append()  — persist locally FIRST (durable record, even if offline)
 *   2. triage()  — score it against the noise budget (the battle computer)
 *   3. record    — held | submitted, with score + reason, on the same row
 *   4. if amplify → Submitter.push() — graduate it up the chain, exactly once
 *
 * Storage and "push upward" are BOTH injected (like EventStore on the loop):
 *   - Merlin → LogStore = Payload(SQLite) collection; Submitter = node-bus
 *   - Nimue  → LogStore = Drizzle(SQLite) table;      Submitter = apiFetch → Core
 *   - Core   → LogStore = Payload collection;         Submitter = direct (chain top)
 *
 * Pure orchestration: no fs, no network, no model. All IO is the injected
 * LogStore + Submitter, so this is runtime-agnostic and fully unit-testable.
 */
import type { AppEvent } from './loop'
import { triage, type TriagePolicy, type TriageResult } from './triage'

/** Lifecycle of a logged signal as it moves up the chain. */
export type LogStatus = 'held' | 'pending' | 'submitted' | 'failed'

/**
 * One row in the local message log. Carries the original signal plus the triage
 * verdict and the submit outcome — so the log alone answers "what did I see, what
 * did I decide, and did it go up?" without consulting anything else.
 */
export interface LogEntry {
  /** Monotonic, sortable id (assigned by the log if the store doesn't). */
  id: string
  ts: number
  /** Signal type — mirrors AppEvent.type ("gps.trip" | "screen.delta" | …). */
  type: string
  /** Which body logged it — "nimue" | "merlin" | "core" | "wear". */
  source: string
  /** The signal body. Kept opaque so any body can log any shape. */
  payload: unknown
  /** Triage outcome, recorded at append time. */
  score: number
  reason: string
  status: LogStatus
  /** Reference returned by the Submitter on success (e.g. a Core message id/url). */
  submittedRef?: string
  /** Why a submit failed (for retry/observability). */
  error?: string
}

/** A new signal to log — the log stamps id/ts/score/reason/status. */
export interface NewSignal {
  type: string
  source: string
  payload: unknown
  /** Optional explicit id (e.g. to dedupe a trip by its own id). */
  id?: string
}

/**
 * Pluggable persistence for the log. Richer than EventStore because the log is
 * queried and mutated row-wise (mark submitted/failed), not replayed as one blob.
 * Implement over Payload, Drizzle, a JSON file, or memory.
 */
export interface LogStore {
  /** Persist a fully-formed row. */
  append(entry: LogEntry): Promise<void>
  /** Newest-first slice for the inspector/admin view. */
  list(limit?: number): Promise<LogEntry[]>
  /** Look one up by id (for idempotency + status updates). */
  get(id: string): Promise<LogEntry | null>
  /** Patch a row in place (status/submittedRef/error). */
  update(id: string, patch: Partial<LogEntry>): Promise<void>
}

/** The "push upward" seam. Returns a ref on success so the log can record it. */
export interface Submitter {
  push(entry: LogEntry): Promise<{ ok: boolean; ref?: string; error?: string }>
}

export interface MessageLogOptions {
  store: LogStore
  /** How submitted signals graduate up the chain. Omit for a log-only body. */
  submitter?: Submitter
  /** The triage policy — the noise budget that decides held vs. graduated. */
  policy: TriagePolicy
  /**
   * Live count of recent amplifications, for the triage noise budget. Default 0
   * (budget disabled). Wire this to a windowed counter to throttle alert storms.
   */
  getRecentAmplifications?: () => number
}

/** Result of logging one signal. */
export interface LogResult {
  entry: LogEntry
  triage: TriageResult
  /** True only when the signal was both worthy AND pushed ok. */
  submitted: boolean
}

/**
 * MessageLog — the per-body local triaging log. Construct with a store, a triage
 * policy, and (optionally) a submitter, then call log() on every local signal.
 */
export class MessageLog {
  private store: LogStore
  private submitter?: Submitter
  private policy: TriagePolicy
  private getRecent: () => number
  private seq = 0

  constructor(opts: MessageLogOptions) {
    this.store = opts.store
    this.submitter = opts.submitter
    this.policy = opts.policy
    this.getRecent = opts.getRecentAmplifications ?? (() => 0)
  }

  /**
   * Log a signal: persist → triage → (if worthy) graduate. Idempotent on id —
   * re-logging the same id never double-submits (returns the existing row).
   */
  async log(signal: NewSignal): Promise<LogResult> {
    // Idempotency: an explicit id that already exists is a replay — return it.
    if (signal.id) {
      const existing = await this.store.get(signal.id)
      if (existing) {
        return {
          entry: existing,
          triage: { amplify: existing.status === 'submitted' || existing.status === 'pending', score: existing.score, reason: existing.reason },
          submitted: existing.status === 'submitted',
        }
      }
    }

    const ts = Date.now()
    const id = signal.id ?? `${ts}-${this.seq++}`

    // Triage reuses the same AppEvent shape the loop uses, so policies are shared.
    const asEvent: AppEvent = { id, ts, type: signal.type, actor: signal.source, source: signal.source, payload: signal.payload }
    const verdict = triage(asEvent, this.policy, this.getRecent())

    const entry: LogEntry = {
      id,
      ts,
      type: signal.type,
      source: signal.source,
      payload: signal.payload,
      score: verdict.score,
      reason: verdict.reason,
      // Worthy + a submitter present → pending (about to push). Otherwise held.
      status: verdict.amplify && this.submitter ? 'pending' : 'held',
    }

    // 1. Persist locally FIRST — the durable record exists before any network.
    await this.store.append(entry)

    // 2. Held signals stop here (logged, not graduated).
    if (!verdict.amplify || !this.submitter) {
      return { entry, triage: verdict, submitted: false }
    }

    // 3. Graduate up the chain. Record the outcome on the row either way.
    try {
      const res = await this.submitter.push(entry)
      if (res.ok) {
        const patch: Partial<LogEntry> = { status: 'submitted', submittedRef: res.ref }
        await this.store.update(id, patch)
        return { entry: { ...entry, ...patch }, triage: verdict, submitted: true }
      }
      const patch: Partial<LogEntry> = { status: 'failed', error: res.error ?? 'submit failed' }
      await this.store.update(id, patch)
      return { entry: { ...entry, ...patch }, triage: verdict, submitted: false }
    } catch (e) {
      const patch: Partial<LogEntry> = { status: 'failed', error: e instanceof Error ? e.message : String(e) }
      await this.store.update(id, patch)
      return { entry: { ...entry, ...patch }, triage: verdict, submitted: false }
    }
  }

  /**
   * Retry the signals that were worthy but failed to graduate (offline outbox).
   * Returns how many were submitted this pass. No-op without a submitter.
   */
  async flushFailed(limit = 50): Promise<number> {
    if (!this.submitter) return 0
    const rows = await this.store.list(limit)
    let sent = 0
    for (const entry of rows) {
      if (entry.status !== 'failed') continue
      try {
        const res = await this.submitter.push(entry)
        if (res.ok) {
          await this.store.update(entry.id, { status: 'submitted', submittedRef: res.ref, error: undefined })
          sent++
        } else {
          await this.store.update(entry.id, { error: res.error ?? 'submit failed' })
        }
      } catch (e) {
        await this.store.update(entry.id, { error: e instanceof Error ? e.message : String(e) })
      }
    }
    return sent
  }

  /** Newest-first view of the log — powers the inspector/admin. */
  async list(limit = 100): Promise<LogEntry[]> {
    return this.store.list(limit)
  }
}

/**
 * In-memory LogStore — the default for tests and log-only bodies. Newest-first
 * list semantics match what the inspector expects.
 */
export class MemoryLogStore implements LogStore {
  private rows: LogEntry[] = []
  async append(entry: LogEntry): Promise<void> {
    this.rows.push(entry)
  }
  async list(limit = 100): Promise<LogEntry[]> {
    return this.rows.slice(-limit).reverse()
  }
  async get(id: string): Promise<LogEntry | null> {
    return this.rows.find((r) => r.id === id) ?? null
  }
  async update(id: string, patch: Partial<LogEntry>): Promise<void> {
    const row = this.rows.find((r) => r.id === id)
    if (row) Object.assign(row, patch)
  }
}
