/**
 * payload-client — thin REST client for Angel OS Payload backend.
 *
 * Pattern (lifted from C:\Dev\mediaserver):
 *   1. Fetch with timeout
 *   2. On success: cache result in localStorage and return { source: 'live' }
 *   3. On failure: return cached result with { source: 'cache' }
 *   4. On no cache:  return { source: 'empty' }
 *
 * Every call is scoped to the currently selected Enterprise (from
 * `getCurrentEnterprise()`), so switching enterprises in the Header swaps the
 * entire data backend without touching call sites.
 */

import { ENTERPRISE_STORAGE_KEY, activeTenantSlug, getEnterpriseById, type Enterprise } from './enterprise'
import { idbGet, idbSet } from './idbCache'

export type PayloadSource = 'live' | 'cache' | 'empty'

/**
 * Cache strategy per call:
 *  - 'network-first' (default): live fetch, cache as the offline fallback.
 *  - 'cache-first': return the cached copy INSTANTLY when present and
 *    revalidate in the background (stale-while-revalidate). For immutable /
 *    slow-moving payloads — a 5MB Work should download once, not per open.
 */
export type CacheMode = 'network-first' | 'cache-first'

export interface PayloadResult<T> {
  data: T | null
  source: PayloadSource
  cachedAt?: number
  error?: string
  responseMs?: number
}

const DEFAULT_TIMEOUT = 6000
const CACHE_PREFIX = 'nimue.cache.'

function isBrowser() {
  return typeof window !== 'undefined'
}

// A selected enterprise may be a registry entry OR a federation tenant the user
// discovered + picked at runtime (stored as JSON).
const SELECTED_ENTERPRISE_KEY = 'nimue.enterprise.selected'

export function getCurrentEnterprise(): Enterprise {
  if (!isBrowser()) return getEnterpriseById(null)
  try {
    const raw = window.localStorage.getItem(SELECTED_ENTERPRISE_KEY)
    if (raw) {
      const ent = JSON.parse(raw) as Enterprise
      // Consolidation (260725): spacesangels.com is the one apex again. A saved
      // selection still pointing at payloadnuke.com is stale — drop it so the app
      // picks up the current default with no manual SWITCH. (This is the same
      // one-way purge as the 260718 version, pointed the other direction.)
      if (!/payloadnuke\.com/i.test(ent.baseUrl || '')) return ent
      window.localStorage.removeItem(SELECTED_ENTERPRISE_KEY)
      window.localStorage.removeItem(ENTERPRISE_STORAGE_KEY)
    }
  } catch {
    /* fall through to registry */
  }
  return getEnterpriseById(window.localStorage.getItem(ENTERPRISE_STORAGE_KEY))
}

/** Set the active enterprise (registry entry or a discovered federation tenant). */
export function setCurrentEnterprise(ent: Enterprise): void {
  if (!isBrowser()) return
  window.localStorage.setItem(SELECTED_ENTERPRISE_KEY, JSON.stringify(ent))
  window.localStorage.setItem(ENTERPRISE_STORAGE_KEY, ent.id)
  window.dispatchEvent(new Event("nimue:portal"))
}

/**
 * Absolute URL on the currently selected enterprise backend.
 *
 * Use this for the rich UI components (chat, livekit, space-ops) that were
 * harvested with a same-origin `SERVER_URL = ''` assumption. This client owns
 * no backend, so every `/api/*` call must be retargeted at the selected
 * enterprise — exactly like `payloadFetch` already does for read data.
 */
export function serverUrl(path = ''): string {
  const base = getCurrentEnterprise().baseUrl.replace(/\/$/, '')
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

// ── Bearer-token auth (mobile-clean; no third-party cookies) ──────────────────
// In-memory token; persisted to native storage by `lib/auth.ts` (Preferences).
// Payload accepts the JWT as `Authorization: JWT <token>`.
let _authToken: string | null = null

export function setAuthToken(token: string | null): void {
  _authToken = token
}
export function getAuthToken(): string | null {
  return _authToken
}
export function authHeaders(): Record<string, string> {
  return _authToken ? { Authorization: `JWT ${_authToken}` } : {}
}

/**
 * Enterprise-aware `fetch` for the rich components. Same semantics as a raw
 * `fetch` (caller owns streaming / JSON / multipart), but the origin and
 * credentials are correct for the selected enterprise.
 *
 * Cross-origin auth (Path A): relies on the backend emitting credentialed CORS
 * (`Access-Control-Allow-Credentials: true` + echoed origin) and `SameSite=None`
 * session cookies. A future bearer-token path can inject `Authorization` here in
 * one place without touching call sites.
 */
/**
 * Absolutize a possibly-relative media/image URL against the active enterprise.
 * Media URLs come back relative (e.g. /api/media/file/x.jpg); the web resolves
 * them same-origin, but Nimue's origin is https://localhost so they must be
 * prefixed with the enterprise base or images 404.
 */
export function absUrl(url: string): string {
  if (!url) return url
  return /^https?:\/\//i.test(url) ? url : serverUrl(url)
}

export function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(serverUrl(path), {
    credentials: 'include',
    ...init,
    headers: { ...authHeaders(), ...(init?.headers || {}) },
  })
}

function cacheKey(enterpriseId: string, path: string) {
  return `${CACHE_PREFIX}${enterpriseId}:${path}`
}

/**
 * IndexedDB-backed cache (quota-proof — the old localStorage layer silently
 * dropped anything past ~5MB, so big Works never cached). Reads fall back to
 * the legacy localStorage entry so pre-upgrade caches keep serving.
 */
async function readCache<T>(enterpriseId: string, path: string): Promise<{ data: T; cachedAt: number } | null> {
  if (!isBrowser()) return null
  const key = cacheKey(enterpriseId, path)
  const idb = await idbGet<{ data: T; cachedAt: number }>(key)
  if (idb) return idb
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

async function writeCache<T>(enterpriseId: string, path: string, data: T): Promise<void> {
  if (!isBrowser()) return
  const key = cacheKey(enterpriseId, path)
  const entry = { data, cachedAt: Date.now() }
  const ok = await idbSet(key, entry)
  if (ok) {
    // Entry now lives in IDB — drop any legacy localStorage copy to free quota.
    try {
      window.localStorage.removeItem(key)
    } catch {
      /* non-critical */
    }
    return
  }
  // IDB unavailable (disabled webview) — best-effort localStorage as before.
  try {
    window.localStorage.setItem(key, JSON.stringify(entry))
  } catch {
    // Quota exceeded — silently drop
  }
}

async function fetchLive<T>(
  enterprise: Enterprise,
  path: string,
  init: (RequestInit & { timeoutMs?: number }) | undefined,
  started: number,
): Promise<PayloadResult<T>> {
  const url = `${enterprise.baseUrl.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`
  const controller = new AbortController()
  const timeoutMs = init?.timeoutMs ?? DEFAULT_TIMEOUT
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      ...init,
      credentials: 'include',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...authHeaders(),
        ...(init?.headers || {}),
      },
    })
    clearTimeout(timer)
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`)
    }
    const data = (await res.json()) as T
    await writeCache(enterprise.id, path, data)
    return { data, source: 'live', responseMs: Date.now() - started }
  } catch (err) {
    clearTimeout(timer)
    return {
      data: null,
      source: 'empty',
      error: err instanceof Error ? err.message : String(err),
      responseMs: Date.now() - started,
    }
  }
}

export async function payloadFetch<T = unknown>(
  path: string,
  init?: RequestInit & { timeoutMs?: number; cacheMode?: CacheMode },
): Promise<PayloadResult<T>> {
  const enterprise = getCurrentEnterprise()
  const started = Date.now()

  // cache-first: serve the stored copy instantly and revalidate behind it.
  // A 5MB Work opens in milliseconds after its first download instead of
  // re-crossing the network per open (and it reads fully offline).
  if (init?.cacheMode === 'cache-first') {
    const cached = await readCache<T>(enterprise.id, path)
    if (cached) {
      void fetchLive<T>(enterprise, path, init, Date.now()).catch(() => {})
      return {
        data: cached.data,
        source: 'cache',
        cachedAt: cached.cachedAt,
        responseMs: Date.now() - started,
      }
    }
    return fetchLive<T>(enterprise, path, init, started)
  }

  const live = await fetchLive<T>(enterprise, path, init, started)
  if (live.source === 'live') return live

  const cached = await readCache<T>(enterprise.id, path)
  if (cached) {
    return {
      data: cached.data,
      source: 'cache',
      cachedAt: cached.cachedAt,
      error: live.error,
      responseMs: Date.now() - started,
    }
  }
  return live
}

// ── Typed accessors ──────────────────────────────────────────────────────────

interface PayloadList<T> {
  docs: T[]
  totalDocs: number
  limit: number
  page: number
  totalPages: number
}

/**
 * `&where[tenant]…` for the portal you are currently in — the ONE way to scope a
 * tenant-owned collection.
 *
 * By id when we have one (discovered portals carry tenantId), else by SLUG: the
 * default registry entries declare `tenantSlug` and no `tenantId`, so an
 * id-only clause came out empty and the view listed the whole node. Returns ''
 * when neither is known, which reads as "no scope" — the caller decides whether
 * that is acceptable.
 */
export function tenantScopeClause(): string {
  const ent = getCurrentEnterprise()
  if (ent.tenantId != null) return `&where[tenant][equals]=${encodeURIComponent(String(ent.tenantId))}`
  const slug = activeTenantSlug(ent)
  return slug ? `&where[tenant.slug][equals]=${encodeURIComponent(slug)}` : ''
}

export const listSpaces = () => {
  // Scope to THIS enterprise's tenant, so a super_admin connected to a specific
  // portal sees only its spaces (not every tenant's).
  //
  // By id when we have one (discovered portals carry tenantId), else by SLUG.
  // The slug fallback is the fix for the default registry entries — they declare
  // `tenantSlug` and no `tenantId`, so the scope clause came out empty and the
  // Spaces view listed all 44 spaces on the node instead of the portal's 2.
  const scope = tenantScopeClause()
  // ponytail: network-first — see listMyPortals. A stale space list hid newly
  // joined rooms until a force-close; cache still covers the offline case.
  return payloadFetch<PayloadList<any>>(`/api/spaces?limit=100&depth=1${scope}`)
}

export const listPosts = () =>
  payloadFetch<PayloadList<any>>('/api/posts?limit=20&depth=1&sort=-publishedAt')

export const listEvents = () =>
  payloadFetch<PayloadList<any>>('/api/events?limit=20&depth=1&sort=-startDate')

export const listProducts = () =>
  payloadFetch<PayloadList<any>>('/api/products?limit=20&depth=1')

export const listOrders = () =>
  payloadFetch<PayloadList<any>>('/api/orders?limit=20&depth=1&sort=-createdAt')

export const listTenants = () =>
  payloadFetch<PayloadList<any>>('/api/tenants?limit=100&depth=0')

export const getMe = () => payloadFetch<{ user: any | null }>('/api/users/me')

export const healthCheck = () => payloadFetch<{ status: string }>('/api/health')
