/**
 * loop.ts — the portable Event Loop spine. "Every action is processed."
 *
 * Generalized from Nimue's events.ts so all three bodies share one loop:
 *   dispatch() persists an event BEFORE side effects (the offline outbox), then
 *   fires synchronous REFLEXES (the cerebellum — cheap, local, no network), then
 *   notifies any CORTEX subscribers whose predicate matches (the brain wake — the
 *   "should the model care?" gate, opt-in, never the default handler).
 *
 * Persistence is injected via an EventStore so each body picks its own backend:
 *   Nimue → Capacitor Preferences, Merlin → a JSON/file store, Wear → its own.
 * The loop itself touches no platform API.
 */

export interface AppEvent {
  /** Monotonic, sortable — ordering + dedupe on replay. */
  id: string
  ts: number
  /** "photo.posted" | "gps.sample" | "screen.delta" | "alert.posted" | … */
  type: string
  actor: string
  /** Which body emitted it — "nimue" | "merlin" | "core" | "wear". */
  source: string
  payload: unknown
  status?: 'local' | 'syncing' | 'synced' | 'failed'
}

export type NewEvent = Omit<AppEvent, 'id' | 'ts'>

/** Pluggable persistence. Implement get/set over any string KV (Preferences, fs, etc.). */
export interface EventStore {
  get(): Promise<string | null>
  set(value: string): Promise<void>
}

/** In-memory store — the default for tests and for bodies that don't persist yet. */
export class MemoryEventStore implements EventStore {
  private value: string | null = null
  async get(): Promise<string | null> {
    return this.value
  }
  async set(value: string): Promise<void> {
    this.value = value
  }
}

export type Reflex = (e: AppEvent) => void
export type CortexHandler = (e: AppEvent) => void | Promise<void>
export type CortexPredicate = (e: AppEvent) => boolean

export interface EventLoopOptions {
  store?: EventStore
  /** Max events kept in the ring log. */
  cap?: number
}

/**
 * One Event Loop instance per body. Construct with your store; register reflexes
 * (sync cerebellum) and cortex subscribers (async brain wake), then dispatch().
 */
export class EventLoop {
  private store: EventStore
  private cap: number
  private cache: AppEvent[] | null = null
  private seq = 0
  private reflexes = new Map<string, Reflex[]>()
  private cortex: Array<{ predicate: CortexPredicate; handler: CortexHandler }> = []
  private listeners = new Set<() => void>()

  constructor(opts: EventLoopOptions = {}) {
    this.store = opts.store ?? new MemoryEventStore()
    this.cap = opts.cap ?? 500
  }

  /** Subscribe to any change in the log (append or status update). Returns unsubscribe. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emitChange(): void {
    for (const fn of this.listeners) {
      try {
        fn()
      } catch {
        /* a listener must never break the loop */
      }
    }
  }

  private async load(): Promise<AppEvent[]> {
    if (this.cache) return this.cache
    try {
      const value = await this.store.get()
      this.cache = value ? (JSON.parse(value) as AppEvent[]) : []
    } catch {
      this.cache = []
    }
    return this.cache
  }

  private async persist(list: AppEvent[]): Promise<void> {
    try {
      await this.store.set(JSON.stringify(list))
    } catch {
      /* best-effort; the in-memory cache still reflects state this session */
    }
  }

  /** Register a cerebellum reflex for an event type. Sync, no network. */
  registerReflex(type: string, fn: Reflex): void {
    const arr = this.reflexes.get(type) ?? []
    arr.push(fn)
    this.reflexes.set(type, arr)
  }

  /**
   * Register a CORTEX subscriber — the model/brain wake. The predicate decides
   * whether this event is worth the model's attention (pair with triage()).
   * Async; runs AFTER reflexes; failures never break dispatch.
   */
  registerCortex(predicate: CortexPredicate, handler: CortexHandler): void {
    this.cortex.push({ predicate, handler })
  }

  /** Append + persist an event. Returns the stamped record. */
  async appendEvent(input: NewEvent): Promise<AppEvent> {
    const list = await this.load()
    const ts = Date.now()
    const e: AppEvent = { status: 'local', ...input, id: `${ts}-${this.seq++}`, ts }
    list.push(e)
    if (list.length > this.cap) list.splice(0, list.length - this.cap)
    await this.persist(list)
    this.emitChange()
    return e
  }

  /** The loop: persist BEFORE side effects, fire reflexes, then notify cortex. */
  async dispatch(input: NewEvent): Promise<AppEvent> {
    const e = await this.appendEvent(input)

    // 1. Cerebellum — synchronous reflexes.
    for (const fn of this.reflexes.get(e.type) ?? []) {
      try {
        fn(e)
      } catch {
        /* a reflex must never break the dispatch */
      }
    }

    // 2. Cortex — async brain wake, gated by predicate. Fire-and-forget so the
    //    caller (a UI action) is never blocked on a model round-trip.
    for (const sub of this.cortex) {
      let matched = false
      try {
        matched = sub.predicate(e)
      } catch {
        matched = false
      }
      if (matched) {
        void Promise.resolve()
          .then(() => sub.handler(e))
          .catch(() => {
            /* a cortex handler must never break the dispatch */
          })
      }
    }

    return e
  }

  /** Newest-first slice of the log — the perception stream view. */
  async readEvents(limit = 100): Promise<AppEvent[]> {
    const list = await this.load()
    return list.slice(-limit).reverse()
  }

  /** Reconcile an event's lifecycle (e.g. syncing → synced/failed). */
  async updateEventStatus(id: string, status: AppEvent['status']): Promise<void> {
    const list = await this.load()
    const ev = list.find((x) => x.id === id)
    if (ev) {
      ev.status = status
      await this.persist(list)
      this.emitChange()
    }
  }
}
