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

import { ENTERPRISE_STORAGE_KEY, getEnterpriseById, type Enterprise } from './enterprise'

export type PayloadSource = 'live' | 'cache' | 'empty'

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
    if (raw) return JSON.parse(raw) as Enterprise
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

function readCache<T>(enterpriseId: string, path: string): { data: T; cachedAt: number } | null {
  if (!isBrowser()) return null
  try {
    const raw = window.localStorage.getItem(cacheKey(enterpriseId, path))
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function writeCache<T>(enterpriseId: string, path: string, data: T) {
  if (!isBrowser()) return
  try {
    window.localStorage.setItem(
      cacheKey(enterpriseId, path),
      JSON.stringify({ data, cachedAt: Date.now() }),
    )
  } catch {
    // Quota exceeded — silently drop
  }
}

export async function payloadFetch<T = unknown>(
  path: string,
  init?: RequestInit & { timeoutMs?: number },
): Promise<PayloadResult<T>> {
  const enterprise = getCurrentEnterprise()
  const url = `${enterprise.baseUrl.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`
  const controller = new AbortController()
  const timeoutMs = init?.timeoutMs ?? DEFAULT_TIMEOUT
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const started = Date.now()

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
    const responseMs = Date.now() - started

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`)
    }

    const data = (await res.json()) as T
    writeCache(enterprise.id, path, data)
    return { data, source: 'live', responseMs }
  } catch (err) {
    clearTimeout(timer)
    const cached = readCache<T>(enterprise.id, path)
    if (cached) {
      return {
        data: cached.data,
        source: 'cache',
        cachedAt: cached.cachedAt,
        error: err instanceof Error ? err.message : String(err),
        responseMs: Date.now() - started,
      }
    }
    return {
      data: null,
      source: 'empty',
      error: err instanceof Error ? err.message : String(err),
      responseMs: Date.now() - started,
    }
  }
}

// ── Typed accessors ──────────────────────────────────────────────────────────

interface PayloadList<T> {
  docs: T[]
  totalDocs: number
  limit: number
  page: number
  totalPages: number
}

export const listSpaces = () => {
  // Scope to THIS enterprise's tenant when known, so a super_admin connected to a
  // specific enterprise sees only its spaces (not every tenant's).
  const { tenantId } = getCurrentEnterprise()
  const scope = tenantId != null ? `&where[tenant][equals]=${encodeURIComponent(String(tenantId))}` : ''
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
