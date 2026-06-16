/**
 * auth.ts — bearer-token authentication for Nimue.
 *
 * Mobile-clean: a Payload JWT (from POST /api/users/login) is stored in native
 * storage (@capacitor/preferences → localStorage on web) and replayed as
 * `Authorization: JWT <token>` by payload-client's apiFetch / payloadFetch.
 * No third-party cookies, which never survive cross-origin on device.
 *
 * Tokens are per-enterprise (you're a different user on each node), keyed by the
 * active enterprise id.
 */

import { Preferences } from '@capacitor/preferences'
import {
  serverUrl,
  setAuthToken,
  getAuthToken,
  getCurrentEnterprise,
  payloadFetch,
} from './payload-client'
import { apexOf } from './enterprise'

const TOKEN_PREFIX = 'nimue.token.'

// Keyed by apex (not per-tenant) so one login roams every portal subdomain of
// the same node without re-authenticating.
function tokenKey(): string {
  return `${TOKEN_PREFIX}${apexOf(getCurrentEnterprise())}`
}

export interface AuthUser {
  id: string | number
  email?: string
  roles?: string[]
  [k: string]: unknown
}

/** Load the saved token for the active enterprise into the in-memory header. */
export async function hydrateToken(): Promise<string | null> {
  const { value } = await Preferences.get({ key: tokenKey() })
  setAuthToken(value ?? null)
  return value ?? null
}

async function persistToken(token: string | null): Promise<void> {
  setAuthToken(token)
  if (token) {
    await Preferences.set({ key: tokenKey(), value: token })
  } else {
    await Preferences.remove({ key: tokenKey() })
  }
}

/** POST /api/users/login → store JWT, return the user. Throws on bad creds. */
export async function login(email: string, password: string): Promise<AuthUser> {
  const res = await fetch(serverUrl('/api/users/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const data = await res.json().catch(() => ({}) as any)
  if (!res.ok || !data?.token) {
    const msg = data?.errors?.[0]?.message || data?.message || `Login failed (HTTP ${res.status})`
    throw new Error(msg)
  }
  await persistToken(data.token as string)
  return data.user as AuthUser
}

/** Clear the token locally (and best-effort server logout). */
export async function logout(): Promise<void> {
  try {
    await fetch(serverUrl('/api/users/logout'), { method: 'POST' })
  } catch {
    /* offline / no session — clearing locally is enough */
  }
  await persistToken(null)
}

/** Current user via /api/users/me (carries the auth header). null if signed out. */
export async function getMe(): Promise<AuthUser | null> {
  const r = await payloadFetch<{ user: AuthUser | null }>('/api/users/me')
  return (r.data as any)?.user ?? null
}

export function isAuthed(): boolean {
  return Boolean(getAuthToken())
}
