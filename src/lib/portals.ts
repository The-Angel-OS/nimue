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

import { payloadFetch, getCurrentEnterprise } from './payload-client'
import { mapTenantToEnterprise, type DiscoveredEnterprise } from './federation'
import { getMe } from './auth'

export interface MyPortal extends DiscoveredEnterprise {
  /** The membership role on this portal (admin / member / …), if provided. */
  role?: string
  status?: string
}

/**
 * Tenants the current user belongs to, mapped to switchable enterprises.
 * Requires an authenticated session (carries the bearer token).
 */
export async function listMyPortals(): Promise<MyPortal[]> {
  const me = await getMe()
  if (!me) return []
  const node = getCurrentEnterprise()

  const r = await payloadFetch<{ docs: any[] }>(
    `/api/tenant-memberships?where[user][equals]=${encodeURIComponent(String(me.id))}` +
      `&where[status][in]=active,pending&depth=2&limit=100`,
  )
  const docs: any[] = (r.data as any)?.docs ?? []

  const byUrl = new Map<string, MyPortal>()
  for (const m of docs) {
    const tenant = m?.tenant
    if (!tenant || typeof tenant !== 'object') continue
    const ent = mapTenantToEnterprise(tenant, node)
    if (!ent) continue
    if (!byUrl.has(ent.baseUrl)) {
      byUrl.set(ent.baseUrl, {
        ...ent,
        role: typeof m.role === 'string' ? m.role : undefined,
        status: typeof m.status === 'string' ? m.status : undefined,
      })
    }
  }
  return [...byUrl.values()].sort((a, b) => a.name.localeCompare(b.name))
}
