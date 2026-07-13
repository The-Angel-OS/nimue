'use client'

/**
 * The Card Stage model — the breathing Delta as a prioritized card surface.
 * (Spec: docs/CARD_STAGE.md in the Core repo.)
 *
 * The stage is a SUBSCRIBER to a set of feeds. Idle → the Delta breathes; a feed
 * emits a Card → it materializes in the focal slot; act/dismiss → it exhales back
 * to the Delta. One surface, many card producers — verse chips, Leo replies,
 * image updates, DMs, remote directives all become card *types*, not new screens.
 *
 * This is the factory principle as UI: a new producer is a new CardFeed, never a
 * new screen. The same component cropped to top-1 is the Nimue Wear watch face.
 */
import { useCallback, useEffect, useState } from 'react'

export type CardKind =
  | 'suggestion' // proactive Leo / the cortex groundskeeper
  | 'link' // verse (open_passage), product, page, booking — a [[ref]]
  | 'image' // most-recent image from a subscribed source (channel/gen)
  | 'ceremony' // guardian-angel birth, and future rites
  | 'update' // screen-update confirmation ("your page — here's the shot")
  | 'dm' // an incoming DM off the AI Bus
  | 'directive' // remote "display X locally" push (Merlin/telemetry/LEO)
  | 'guardian' // a spoken Leo reply from the delta's own voice loop

export interface CardAction {
  label: string
  kind: 'primary' | 'secondary' | 'dismiss'
  run: () => void | Promise<void>
}

export interface Card {
  id: string
  kind: CardKind
  /** higher wins; defaults to the kind's band (see PRIORITY). */
  priority?: number
  /** feed id that produced it — for dedupe + subscription management. */
  source: string
  title?: string
  body?: string
  /** for kind:'image' / rich cards. */
  imageUrl?: string
  /** 0–3; the first is the tap-to-open default. */
  actions: CardAction[]
  /** "tap for detail" target (a full screen). */
  detailHref?: string
  createdAt: number
  /** auto-expire (e.g. a suggestion that goes stale). */
  ttlMs?: number
  /** accent color override; defaults per kind. */
  accent?: string
  /** eyebrow label above the title (e.g. "✦ DAILY BREAD"). */
  eyebrow?: string
}

/** Anything that can push cards into the stage. Returns an unsubscribe. */
export interface CardFeed {
  id: string
  subscribe(emit: (card: Card) => void): () => void
}

/** Priority bands (higher = more urgent). Numbers tunable; ordering is the point. */
export const PRIORITY: Record<CardKind, number> = {
  directive: 90,
  dm: 70,
  ceremony: 60,
  guardian: 55,
  update: 50,
  link: 40,
  image: 30,
  suggestion: 20,
}

export const KIND_ACCENT: Record<CardKind, string> = {
  directive: 'var(--lcars-red)',
  dm: 'var(--lcars-blue)',
  ceremony: 'var(--lcars-amber)',
  guardian: 'var(--lcars-blue)',
  update: 'var(--lcars-green)',
  link: 'var(--lcars-lavender)',
  image: 'var(--lcars-peach)',
  suggestion: 'var(--lcars-green)',
}

export function cardPriority(c: Card): number {
  return c.priority ?? PRIORITY[c.kind] ?? 0
}

/** Sort: priority desc, then newest first within a band. */
function rank(a: Card, b: Card): number {
  return cardPriority(b) - cardPriority(a) || b.createdAt - a.createdAt
}

export interface CardStageApi {
  /** the card currently in the focal slot (null → idle, Delta breathes). */
  current: Card | null
  /** VISIBLE cards (not dismissed), ranked — current first. */
  cards: Card[]
  /** index of `current` within `cards` (for the stack dots). */
  index: number
  /** move to the next / previous visible card. */
  next: () => void
  prev: () => void
  /** dismiss a card (runs its `dismiss` action). It's HIDDEN, not destroyed —
   *  resurface() brings it back, and a fresh emit of the same id un-hides it. */
  dismiss: (id: string) => void
  /** bring every dismissed card back into the queue (the "show cleared" action). */
  resurface: () => void
  /** how many cards are currently dismissed (drives the resurface affordance). */
  dismissedCount: number
  /** imperative push — the delta's voice loop emits Leo replies through this. */
  emit: (card: Card) => void
}

/**
 * The stage queue. Subscribes to every feed; maintains a priority-ranked list;
 * a new higher-priority card SWAPS IN (the shown card is pushed onto the queue,
 * never dropped); ttl expiry silently prunes. `viewId` tracks which card the
 * user is looking at so a background emit doesn't yank the focal slot unless it
 * outranks what's shown.
 */
// ── Persistent module store ──────────────────────────────────────────────────
// The queue lives at MODULE scope, NOT component state, so it SURVIVES leaving
// Home and coming back (Ken: "new cards vanish after you switch away and back").
// There's one CardStage (home), so one shared session queue. TTL prunes stale
// cards (guardian replies carry a ttl so the session's responses don't pile up
// forever). Feeds re-emit their cards on remount (idempotent by id), so the
// preliminary cards refresh in place while the session's responses stay put.
interface StageStore {
  cards: Card[]
  dismissed: Set<string>
  viewId: string | null
}
const _store: StageStore = { cards: [], dismissed: new Set(), viewId: null }
const _subs = new Set<() => void>()
function _notify() {
  _subs.forEach((f) => {
    try {
      f()
    } catch {
      /* best-effort */
    }
  })
}
function _visible(): Card[] {
  return _store.cards.filter((c) => !_store.dismissed.has(c.id))
}
function _upsert(card: Card) {
  _store.cards = [..._store.cards.filter((c) => c.id !== card.id), card].sort(rank)
  _store.dismissed.delete(card.id) // a fresh emit of a hidden card un-hides it
  _notify()
}
function _sweep() {
  const now = Date.now()
  const kept = _store.cards.filter((c) => !c.ttlMs || now - c.createdAt < c.ttlMs)
  if (kept.length !== _store.cards.length) {
    _store.cards = kept
    _notify()
  }
}

export function useCardStage(feeds: CardFeed[]): CardStageApi {
  const [, tick] = useState(0)
  const rerender = useCallback(() => tick((t) => (t + 1) % 1_000_000), [])

  // Re-render this component whenever the shared store changes.
  useEffect(() => {
    _subs.add(rerender)
    rerender() // sync to whatever's already in the store (survived a remount)
    return () => {
      _subs.delete(rerender)
    }
  }, [rerender])

  // Feeds subscribe on mount, emit into the SHARED store (idempotent by id).
  const feedsKey = feeds.map((f) => f.id).join('|')
  useEffect(() => {
    const unsubs = feeds.map((f) => f.subscribe(_upsert))
    return () => unsubs.forEach((u) => {
      try {
        u()
      } catch {
        /* best-effort */
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedsKey])

  // TTL sweep while mounted.
  useEffect(() => {
    const t = setInterval(_sweep, 5000)
    return () => clearInterval(t)
  }, [])

  const visible = _visible()
  const viewIdx = _store.viewId ? visible.findIndex((c) => c.id === _store.viewId) : -1
  const index = viewIdx >= 0 ? viewIdx : visible.length ? 0 : -1
  const current = index >= 0 ? visible[index] : null

  const step = useCallback((dir: 1 | -1) => {
    const list = _visible()
    if (!list.length) return
    const cur = _store.viewId ? list.findIndex((c) => c.id === _store.viewId) : 0
    const at = cur < 0 ? 0 : cur
    const to = Math.min(Math.max(at + dir, 0), list.length - 1)
    _store.viewId = list[to].id
    _notify()
  }, [])
  const next = useCallback(() => step(1), [step])
  const prev = useCallback(() => step(-1), [step])

  const dismiss = useCallback((id: string) => {
    const card = _store.cards.find((c) => c.id === id)
    const act = card?.actions.find((a) => a.kind === 'dismiss')
    if (act) {
      try {
        void act.run()
      } catch {
        /* best-effort */
      }
    }
    _store.dismissed.add(id)
    if (_store.viewId === id) {
      _store.viewId = _visible()[0]?.id ?? null
    }
    _notify()
  }, [])

  const resurface = useCallback(() => {
    _store.dismissed.clear()
    _store.viewId = null
    _notify()
  }, [])

  const emit = useCallback((card: Card) => _upsert(card), [])
  const dismissedCount = _store.cards.filter((c) => _store.dismissed.has(c.id)).length

  return { current, cards: visible, index, next, prev, dismiss, resurface, dismissedCount, emit }
}
