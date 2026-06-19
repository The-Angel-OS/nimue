/**
 * events.ts — the local Event Loop spine. "Every action is processed."
 *
 * Every UI action becomes an AppEvent on ONE append-only local log. dispatch()
 * persists it BEFORE any side effect (the log is the offline outbox), then runs
 * synchronous reflexes (the cerebellum). The model/cortex is a separate opt-in
 * subscriber — NOT wired in slice 1, so this never touches the AI budget.
 *
 * See docs/EVENT_LOOP.md (Merlin) for the full design. Persistence is a capped
 * ring in Capacitor Preferences for now; swap to SQLite behind this API later.
 */
import { Preferences } from '@capacitor/preferences'

const KEY = 'nimue.eventlog'
const CAP = 500

export interface AppEvent {
  /** Monotonic, sortable — ordering + dedupe on replay. */
  id: string
  ts: number
  /** "photo.posted" | "enterprise.locked" | "channel.opened" | … */
  type: string
  actor: string
  /** Which body emitted it — "nimue" | "merlin" | "core". */
  source: string
  payload: unknown
  status?: 'local' | 'syncing' | 'synced' | 'failed'
}

export type NewEvent = Omit<AppEvent, 'id' | 'ts'>

let cache: AppEvent[] | null = null
let seq = 0
const reflexes = new Map<string, Array<(e: AppEvent) => void>>()
const listeners = new Set<() => void>()

/** Subscribe to any change in the log (append or status update). Returns an unsubscribe. */
export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emitChange(): void {
  for (const fn of listeners) {
    try {
      fn()
    } catch {
      /* a listener must never break the loop */
    }
  }
}

async function load(): Promise<AppEvent[]> {
  if (cache) return cache
  try {
    const { value } = await Preferences.get({ key: KEY })
    cache = value ? (JSON.parse(value) as AppEvent[]) : []
  } catch {
    cache = []
  }
  return cache
}

async function persist(list: AppEvent[]): Promise<void> {
  try {
    await Preferences.set({ key: KEY, value: JSON.stringify(list) })
  } catch {
    /* best-effort; the in-memory cache still reflects state this session */
  }
}

/** Register a cerebellum reflex for an event type. Sync, no network. */
export function registerReflex(type: string, fn: (e: AppEvent) => void): void {
  const arr = reflexes.get(type) ?? []
  arr.push(fn)
  reflexes.set(type, arr)
}

/** Append + persist an event. Returns the stamped record. */
export async function appendEvent(input: NewEvent): Promise<AppEvent> {
  const list = await load()
  const ts = Date.now()
  const e: AppEvent = { status: 'local', ...input, id: `${ts}-${seq++}`, ts }
  list.push(e)
  if (list.length > CAP) list.splice(0, list.length - CAP)
  await persist(list)
  emitChange()
  return e
}

/** The loop: persist BEFORE side effects, then fire reflexes synchronously. */
export async function dispatch(input: NewEvent): Promise<AppEvent> {
  const e = await appendEvent(input)
  for (const fn of reflexes.get(e.type) ?? []) {
    try {
      fn(e)
    } catch {
      /* a reflex must never break the dispatch */
    }
  }
  return e
}

/** Newest-first slice of the log — the perception stream view. */
export async function readEvents(limit = 100): Promise<AppEvent[]> {
  const list = await load()
  return list.slice(-limit).reverse()
}

/** Reconcile an event's lifecycle (e.g. syncing → synced/failed). */
export async function updateEventStatus(id: string, status: AppEvent['status']): Promise<void> {
  const list = await load()
  const ev = list.find((x) => x.id === id)
  if (ev) {
    ev.status = status
    await persist(list)
    emitChange()
  }
}
