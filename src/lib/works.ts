/**
 * works.ts — the Library (Works) reader, thin-client side.
 *
 * Works are file-based "souls" on the backend (markdown case-files + illustrated
 * books). Nimue can't read the server filesystem, so it consumes the public
 * read-only Works API:
 *
 *   GET /api/works-ops/list           → WorkSummary[]
 *   GET /api/works-ops/get?soul=<id>  → WorkDetail (document | book)
 *
 * Public (no auth needed) but still scoped to the active enterprise base, since a
 * subscriber node may carry a different Library than the platform. Cached via
 * payloadFetch so the Library reads offline once visited (Audible-like).
 */

import { payloadFetch, getCurrentEnterprise } from './payload-client'
import { activeTenantSlug } from './enterprise'

/** ?tenant=<slug> for the active enterprise, so the backend scopes Works. */
function tenantParam(): string {
  const slug = activeTenantSlug(getCurrentEnterprise())
  return slug ? `?tenant=${encodeURIComponent(slug)}` : ''
}

export interface WorkSummary {
  id: string
  title: string
  subtitle: string
  description: string
  status: string
  statusColor: string
  tags: string[]
  type: 'document' | 'book'
  cover: string | null
  unitCount: number
  canonicalOrigin: string | null
  /** Canonical editable home endeavor (tenant slug). */
  home?: string
}

export interface WorkDoc {
  id: string
  title: string
  date: string
  description: string
  tier: string
  badge: string | null
  badgeColor: string | null
  image: string | null
  body: string
}

export interface WorkPage {
  order: number
  image: string | null
  title: string | null
  slug: string
  text: string
  /** Book hierarchy (collection-of-books works, e.g. scripture). Null on flat
   *  single-book works. When present, the reader groups pages by book into a
   *  Book → Chapter navigation. */
  book?: string | null
  bookName?: string | null
  chapter?: number | null
  ref?: string | null
}

export interface WorkLink {
  label: string
  url: string
}

export interface WorkDetail extends WorkSummary {
  // document souls
  defaultDoc?: string
  links?: WorkLink[]
  docs?: WorkDoc[]
  // book works
  baseLanguage?: string
  languages?: { code: string; name: string; rtl?: boolean }[]
  pages?: WorkPage[]
}

export async function listWorks(): Promise<{ works: WorkSummary[]; source: string; error?: string }> {
  // cache-first: the shelf renders instantly from the last visit; new titles
  // appear on the next open via the background revalidation.
  const r = await payloadFetch<{ ok: boolean; works: WorkSummary[] }>(`/api/works-ops/list${tenantParam()}`, {
    cacheMode: 'cache-first',
  })
  return { works: (r.data as any)?.works ?? [], source: r.source, error: r.error }
}

export async function getWork(soul: string): Promise<{ work: WorkDetail | null; source: string; error?: string }> {
  const slug = activeTenantSlug(getCurrentEnterprise())
  const tenantQ = slug ? `&tenant=${encodeURIComponent(slug)}` : ''
  // cache-first + a long timeout: a Work is immutable-ish and can be BIG (the
  // Holy Bible is ~5MB in one response — the default 6s timeout aborted it on
  // mobile data, which read as "Work not found"). Download once → open in
  // milliseconds forever after, fully offline; revalidation rides behind.
  const r = await payloadFetch<WorkDetail>(`/api/works-ops/get?soul=${encodeURIComponent(soul)}${tenantQ}`, {
    cacheMode: 'cache-first',
    timeoutMs: 60_000,
  })
  return { work: (r.data as any) ?? null, source: r.source, error: r.error }
}

// ── Daily Bread — GET /api/works-ops/daily ─────────────────────────────────
// The deterministic 3-verses-a-day journey through the canon. Same date ⇒ same
// verses on Core, Nimue, and every node. Cached via payloadFetch so today's
// bread reads offline once fetched.

export interface DailyBreadVerse {
  v: number
  t: string
  ref: string | null
  book: string | null
  bookName: string | null
  chapter: number | null
  pageOrder: number
}

export interface DailyBread {
  ok: boolean
  soul: string
  translation: string
  date: string
  dayNumber: number
  /** Display reference, e.g. "Genesis 1:1–3". */
  ref: string
  verses: DailyBreadVerse[]
  /** Deep-link target: the chapter page to open in the reader. `ref` (e.g.
   *  "GEN.22") is the stable key; `order` differs by source, so resolve by ref. */
  page: { order: number; title: string | null; ref: string | null } | null
  progress: { totalVerses: number; percent: number }
}

export async function getDailyBread(soul = 'holy-bible'): Promise<{ bread: DailyBread | null; source: string; error?: string }> {
  const r = await payloadFetch<DailyBread>(`/api/works-ops/daily?soul=${encodeURIComponent(soul)}`, { cacheMode: 'cache-first' })
  const bread = (r.data as any) ?? null
  return { bread: bread?.ok ? bread : null, source: r.source, error: r.error }
}

// ── Daily Bread streak — GET/POST /api/works-ops/daily/progress ─────────────
// The tracked-streak piece: how far someone's read + their consecutive-day streak.
// Non-forcing — reading is a gift; this just remembers so the home can show it.

export interface DailyBreadProgress {
  furthestDay: number
  lastReadDate: string | null
  streak: number
  longestStreak: number
  versesPerDay: number
  totalDaysRead: number
}

const PROGRESS_PATH = '/api/works-ops/daily/progress'

/** The signed-in user's streak/progress. cache-first so it paints instantly. */
export async function getDailyBreadProgress(): Promise<DailyBreadProgress | null> {
  const r = await payloadFetch<{ ok: boolean; progress: DailyBreadProgress }>(PROGRESS_PATH, { cacheMode: 'cache-first' })
  return (r.data as any)?.progress ?? null
}

/** Mark today's Daily Bread read (idempotent per calendar day) → advances streak. */
export async function recordDailyBreadRead(dayNumber: number): Promise<DailyBreadProgress | null> {
  const r = await payloadFetch<{ ok: boolean; progress: DailyBreadProgress }>(PROGRESS_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dayNumber }),
  })
  return (r.data as any)?.progress ?? null
}
