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
const SUPER_ROLES = ['super_admin', 'admin', 'archangel']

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

  return [...byUrl.values()].sort((a, b) => a.name.localeCompare(b.name))
}
