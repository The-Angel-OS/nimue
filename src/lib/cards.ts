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
import { useCallback, useEffect, useRef, useState } from 'react'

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
export function useCardStage(feeds: CardFeed[]): CardStageApi {
  const [cards, setCards] = useState<Card[]>([])
  // The card the user is actively viewing (may not be the top-ranked one if they
  // swiped). null → follow the top rank (idle or the highest card).
  const [viewId, setViewId] = useState<string | null>(null)
  const viewRef = useRef<string | null>(null)
  viewRef.current = viewId
  // Dismissed = HIDDEN, not deleted — so a card can be resurfaced (Ken: "couldn't
  // figure a way to resurface it"). Cleared when the card is re-emitted or on resurface().
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set())

  const upsert = useCallback((card: Card) => {
    setCards((prev) => {
      const without = prev.filter((c) => c.id !== card.id)
      return [...without, card].sort(rank)
    })
    // A fresh emit of a dismissed card un-hides it (e.g. a newer DM message).
    setDismissedIds((prev) => {
      if (!prev.has(card.id)) return prev
      const n = new Set(prev)
      n.delete(card.id)
      return n
    })
  }, [])

  // Subscribe to all feeds; clean up on unmount / feed change.
  const feedsKey = feeds.map((f) => f.id).join('|')
  useEffect(() => {
    const unsubs = feeds.map((f) => f.subscribe(upsert))
    return () => unsubs.forEach((u) => {
      try {
        u()
      } catch {
        /* best-effort */
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedsKey, upsert])

  // TTL sweep — prune expired cards once a second (cheap; the list is tiny).
  useEffect(() => {
    if (!cards.some((c) => c.ttlMs)) return
    const t = setInterval(() => {
      const now = Date.now()
      setCards((prev) => prev.filter((c) => !c.ttlMs || now - c.createdAt < c.ttlMs))
    }, 1000)
    return () => clearInterval(t)
  }, [cards])

  // VISIBLE = ranked, minus dismissed. The focal card is the one the user swiped
  // to (if still visible), else the top-ranked visible card.
  const visible = cards.filter((c) => !dismissedIds.has(c.id)) // cards is already sorted
  const viewIdx = viewId ? visible.findIndex((c) => c.id === viewId) : -1
  const index = viewIdx >= 0 ? viewIdx : visible.length ? 0 : -1
  const current = index >= 0 ? visible[index] : null

  // Move within the VISIBLE list. Refs so the callbacks stay stable.
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const step = useCallback((dir: 1 | -1) => {
    const list = visibleRef.current
    if (!list.length) return
    const cur = viewRef.current ? list.findIndex((c) => c.id === viewRef.current) : 0
    const at = cur < 0 ? 0 : cur
    const to = Math.min(Math.max(at + dir, 0), list.length - 1)
    setViewId(list[to].id)
  }, [])
  const next = useCallback(() => step(1), [step])
  const prev = useCallback(() => step(-1), [step])

  const cardsRef = useRef(cards)
  cardsRef.current = cards
  const dismiss = useCallback((id: string) => {
    const card = cardsRef.current.find((c) => c.id === id)
    const act = card?.actions.find((a) => a.kind === 'dismiss')
    if (act) {
      try {
        void act.run()
      } catch {
        /* best-effort */
      }
    }
    setDismissedIds((prev) => new Set(prev).add(id))
    if (viewRef.current === id) {
      const remaining = visibleRef.current.filter((c) => c.id !== id)
      setViewId(remaining[0]?.id ?? null)
    }
  }, [])

  const resurface = useCallback(() => {
    setDismissedIds(new Set())
    setViewId(null) // jump back to the top-ranked card
  }, [])

  const emit = useCallback((card: Card) => upsert(card), [upsert])

  const dismissedCount = cards.filter((c) => dismissedIds.has(c.id)).length

  return { current, cards: visible, index, next, prev, dismiss, resurface, dismissedCount, emit }
}
