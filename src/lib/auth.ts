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
  apiFetch,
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

/**
 * Passwordless — step 1: ask Core to email a 6-digit code. Never throws on an
 * unknown email (no existence oracle); returns {ok:false} only on a real error.
 * `devCode` is present only in a dev server with no email provider.
 */
export async function requestOtp(email: string): Promise<{ ok: boolean; devCode?: string; error?: string }> {
  const res = await fetch(serverUrl('/api/auth/request-otp'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email }),
  })
  const data = await res.json().catch(() => ({}) as any)
  if (!res.ok) return { ok: false, error: data?.message || `Couldn't send a code (HTTP ${res.status})` }
  return { ok: true, devCode: data?.devCode }
}

/** Passwordless — step 2: verify the code → store JWT, return the user. Throws on failure. */
export async function verifyOtp(email: string, code: string): Promise<AuthUser> {
  const res = await fetch(serverUrl('/api/auth/verify-otp'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, code }),
  })
  const data = await res.json().catch(() => ({}) as any)
  if (!res.ok || !data?.token) {
    throw new Error(data?.errors?.[0]?.message || data?.message || `Sign-in failed (HTTP ${res.status})`)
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

export interface GuardianAngelResult {
  ok: boolean
  /** The angel's URL, when provisioned/returned. */
  url?: string
  /** True when the user already had an angel (returned, not freshly minted). */
  alreadyExisted?: boolean
  /** True when self-provisioning is dark on the server (flag off) — expected pre-launch. */
  disabled?: boolean
}

/**
 * THE MAGNETIC ANCHOR — ensure this user has their home guardian angel.
 *
 * Every Nimue user is born attached to a personal guardian-angel portal on the
 * platform (spacesangels.com) — no "create an account" seam, it just exists from
 * the first sign-in. This calls the idempotent claim endpoint, so it's safe to
 * run on every login and every app-open: first time it provisions, after that it
 * hands the same angel back.
 *
 * Only meaningful on the PLATFORM node (that's where personal angels live), so it
 * no-ops on other enterprises. Fail-soft — never blocks sign-in.
 *
 * @see Core: src/endpoints/claim-guardian-angel.ts
 */
export async function ensureGuardianAngel(): Promise<GuardianAngelResult> {
  const ent = getCurrentEnterprise()
  const isPlatform = ent.id === 'platform' || /spacesangels\.com/i.test(ent.baseUrl)
  if (!isPlatform) return { ok: false }

  try {
    const res = await apiFetch('/api/provision-ops/claim-guardian-angel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    // 403 = self-provisioning not enabled on this node yet (expected pre-launch).
    if (res.status === 403) return { ok: false, disabled: true }
    const data = (await res.json().catch(() => ({}))) as {
      url?: string
      alreadyExisted?: boolean
    }
    if (!res.ok) return { ok: false }
    return { ok: true, url: data.url, alreadyExisted: data.alreadyExisted }
  } catch {
    // Offline / transient — the next app-open retries. Never surface to the user.
    return { ok: false }
  }
}
