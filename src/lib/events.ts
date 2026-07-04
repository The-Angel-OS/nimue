/**
 * events.ts — Nimue's adapter over the shared Event Loop spine (@angel-os/brain).
 *
 * The loop engine now lives in the portable package (one source of truth across
 * Merlin, Nimue, Wear). This file is the ONLY Nimue-specific glue: it injects a
 * Capacitor Preferences-backed EventStore and re-exports the same module-level
 * API the app already uses (dispatch / registerReflex / subscribe / readEvents /
 * updateEventStatus / appendEvent), so every existing import keeps working.
 *
 * The cortex (model wake) is available via loop.registerCortex — see cortex.ts.
 * See docs/EVENT_LOOP.md for the full design.
 */
import { Preferences } from '@capacitor/preferences'
import { EventLoop, type EventStore, type AppEvent, type NewEvent } from '@angel-os/brain'

export type { AppEvent, NewEvent } from '@angel-os/brain'

const KEY = 'nimue.eventlog'

/** Capacitor Preferences-backed persistence for the ring log. */
const capacitorStore: EventStore = {
  async get() {
    try {
      const { value } = await Preferences.get({ key: KEY })
      return value ?? null
    } catch {
      return null
    }
  },
  async set(value: string) {
    try {
      await Preferences.set({ key: KEY, value })
    } catch {
      /* best-effort */
    }
  },
}

/** The one Event Loop instance for this body. */
export const loop = new EventLoop({ store: capacitorStore, cap: 500 })

// ── Module-level API (unchanged surface for the rest of the app) ──────────────

export const subscribe = (fn: () => void): (() => void) => loop.subscribe(fn)
export const registerReflex = (type: string, fn: (e: AppEvent) => void): void =>
  loop.registerReflex(type, fn)
export const appendEvent = (input: NewEvent): Promise<AppEvent> => loop.appendEvent(input)
export const dispatch = (input: NewEvent): Promise<AppEvent> => loop.dispatch(input)
export const readEvents = (limit = 100): Promise<AppEvent[]> => loop.readEvents(limit)
export const updateEventStatus = (id: string, status: AppEvent['status']): Promise<void> =>
  loop.updateEventStatus(id, status)
