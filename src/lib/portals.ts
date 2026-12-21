/**
 * portals.ts — "My Portals" switcher source.
 *
 * Mirrors the angels-os dashboard TenantChooser: list the tenants (portals /
 * endeavors) the signed-in user is a MEMBER of (tenant-memberships, active or
 * pending), so they can roam sub-portals DNN-style. Distinct from federation
 * discovery (`federation.ts`), which finds ANY public enterprise to join.
 *
 * Switching = setCurrentEnterprise(portal). Because the token is keyed by apex,
 * roaming portals under the same node needs no re-login.
 */

import { getAuthToken, payloadFetch, getCurrentEnterprise } from './payload-client'
import { mapTenantToEnterprise, type DiscoveredEnterprise } from './federation'
import { getMe } from './auth'

export interface MyPortal extends DiscoveredEnterprise {
  /** The membership role on this portal (admin / member / …), if provided. */
  role?: string
  status?: string
}

const FAVORITE_KEY = 'nimue.favoritePortal'

/** The user's chosen HOME portal (full object so Home can switch straight to it). */
export function getFavoritePortal(): MyPortal | null {
  try {
    const raw = window.localStorage.getItem(FAVORITE_KEY)
    return raw ? (JSON.parse(raw) as MyPortal) : null
  } catch {
    return null
  }
}

/** Set (or clear, with null) the home portal. */
export function setFavoritePortal(p: MyPortal | null): void {
  try {
    if (p) window.localStorage.setItem(FAVORITE_KEY, JSON.stringify(p))
    else window.localStorage.removeItem(FAVORITE_KEY)
  } catch {
    /* ignore */
  }
}

/** Diocese/enterprise a portal belongs to, derived from its host. */
export function dioceseOf(baseUrl: string): { label: string; color: string } {
  const host = baseUrl.replace(/^https?:\/\//, '')
  if (host.includes('kendev.co')) return { label: 'KENDEV', color: 'var(--lcars-blue)' }
  if (host.includes('spacesangels.com')) return { label: 'ANGEL OS', color: 'var(--lcars-green)' }
  // Unknown apex → show the registrable domain as the diocese label.
  const parts = host.split('.')
  return { label: (parts.slice(-2).join('.') || host).toUpperCase(), color: 'var(--lcars-lavender)' }
}

/**
 * Tenants the current user belongs to, mapped to switchable enterprises.
 * Requires an authenticated session (carries the bearer token).
 */
const SUPER_ROLES = ['super_admin', 'admin', 'archangel']

/**
 * "Advanced permissions" — an elevated user (super_admin / admin / archangel).
 * Gates power-user affordances (e.g. Find an Enterprise to join) so the 99% see a
 * clean surface and only advanced operators get the federation-join controls.
 */
export async function hasAdvancedPermissions(): Promise<boolean> {
  const me = await getMe()
  const roles = Array.isArray(me?.roles) ? ((me as { roles?: unknown }).roles as string[]) : []
  return roles.some((r) => SUPER_ROLES.includes(r))
}

/**
 * ponytail: NETWORK-FIRST on purpose. cache-first served the stored copy and
 * threw the revalidated result away (payload-client.ts) — nothing re-rendered —
 * so a portal you were just invited to, or one Leo just commissioned for you,
 * stayed invisible until the app was force-closed. That was the 260827
 * identity-refresh bug. These are tiny queries; network-first still falls back
 * to the cache when offline, so nothing is lost but the staleness.
 */
const OWNER_ROLES = new Set([
  'super_admin',
  'admin',
  'archangel',
  'tenant_admin',
  'tenant_manager',
  'owner',
])

/**
 * Count how many portals the signed-in user OWNS or manages (including their
 * personal Guardian Angel portal). Used by Home to dynamically show the
 * prominent "+ Create Your Guardian Angel Portal" CTA ONLY when count === 0.
 * Returns null if the check fails (offline/unauthed) so Home never flashes a false CTA.
 */
export async function countOwnedPortals(): Promise<number | null> {
  try {
    const portals = await listMyPortals()
    return portals.filter(
      (p) =>
        Boolean(p.isGuardianAngel) ||
        (typeof p.role === 'string' && OWNER_ROLES.has(p.role.toLowerCase())),
    ).length
  } catch {
    return null
  }
}


export type SyncChannel = {name:string; slug:string; spaceId:number; spaceName:string; messages?:number; originals?:number; owned?:number}
export async function cameraDirectory(target?:string|number,prepare=false) {
  const node=getCurrentEnterprise()
  const jwt=getAuthToken()
  if (!jwt || !/^https:\/\/(?:[a-z0-9-]+\.)?spacesangels\.com\/?$/i.test(node.baseUrl))
    throw Error('Sign in to Spaces Angels first.')
  const result=await fetch(target?'https://www.spacesangels.com/api/nimue/home':'https://www.spacesangels.com/api/nimue/portals',{
    ...(target?{method:'POST',body:JSON.stringify({tenantId:target,action:prepare?'prepare':'preview'})}:{}),
    headers:{ Authorization:'JWT '+jwt, 'Content-Type':'application/json' },cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)
  })
  if (!result.ok) throw Error('Cannot verify your portals. Reconnect and try again.')
  const data=await result.json()
  if (!data.userId) throw Error('Please sign in again.')
  const sites:MyPortal[]=[]
  for (const t of data.sites || []) {
    const site=mapTenantToEnterprise(t,node)
    if(site) sites.push({...site,role:t.sync?'owner':'open',status:'active'})
  }
  return {sites,userId:Number(data.userId),channels:(data.channels || []) as SyncChannel[]}
}

export async function listMyPortals(): Promise<MyPortal[]> {
  const me = await getMe()
  if (!me) return []
  const node = getCurrentEnterprise()
  const roles = Array.isArray(me.roles) ? (me.roles as string[]) : []
  const isSuper = roles.some((r) => SUPER_ROLES.includes(r))

  const byUrl = new Map<string, MyPortal>()
  const add = (ent: MyPortal | null) => {
    if (ent && !byUrl.has(ent.baseUrl)) byUrl.set(ent.baseUrl, ent)
  }

  if (isSuper) {
    // Mirror the dashboard: super_admins roam ALL tenants on this node, with or
    // without an explicit membership row.
    const r = await payloadFetch<{ docs: any[] }>('/api/tenants?limit=200&depth=0')
    for (const t of (r.data as any)?.docs ?? []) {
      const ent = mapTenantToEnterprise(t, node)
      if (ent) add({ ...ent, role: 'super_admin' })
    }
  } else {
    const r = await payloadFetch<{ docs: any[] }>(
      `/api/tenant-memberships?where[user][equals]=${encodeURIComponent(String(me.id))}` +
        `&where[status][in]=active,pending&depth=2&limit=100`,
    )
    for (const m of (r.data as any)?.docs ?? []) {
      const tenant = m?.tenant
      if (!tenant || typeof tenant !== 'object') continue
      const ent = mapTenantToEnterprise(tenant, node)
      if (ent) {
        add({
          ...ent,
          role: typeof m.role === 'string' ? m.role : undefined,
          status: typeof m.status === 'string' ? m.status : undefined,
        })
      }
    }
  }

  try {
    for (const site of (await cameraDirectory()).sites) add(site)
  } catch { /* retain existing memberships offline */ }
  return [...byUrl.values()].sort((a, b) => a.name.localeCompare(b.name))
}
