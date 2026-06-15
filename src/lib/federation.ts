/**
 * federation.ts — discover any Enterprise in the federation.
 *
 * Each node publicly lists its tenants at `/api/tenants`. Nimue queries the
 * known entry nodes (platform + federation), maps each tenant → an Enterprise
 * the client can talk to (its subdomain), dedupes, and lets the user search +
 * select one. This is "find any Enterprise out of the box" — no auth required
 * to browse; auth happens after you pick where to sign in.
 */

import { ENTERPRISES, type Enterprise } from './enterprise'

export interface DiscoveredEnterprise extends Enterprise {
  logo?: string | null
  primaryColor?: string | null
  /** Which entry node surfaced this enterprise */
  via: string
}

// Entry nodes we trust to enumerate the federation (the https registry entries).
const DISCOVERY_NODES = ENTERPRISES.filter((e) => e.baseUrl.startsWith('https://'))

function toEnterprise(t: any, node: Enterprise): DiscoveredEnterprise | null {
  const domain: string | undefined =
    t?.domain || (Array.isArray(t?.domains) && t.domains[0]) || undefined
  if (!domain || typeof domain !== 'string') return null
  const b = t?.branding ?? {}
  return {
    id: t?.slug ?? String(t?.id),
    name: b.siteName ?? t?.name ?? t?.slug ?? domain,
    baseUrl: `https://${domain.replace(/^https?:\/\//, '')}`,
    tagline: b.tagline ?? node.name,
    logo: b.logo ?? null,
    primaryColor: b.primaryColor ?? null,
    via: node.name,
  }
}

/** Fan out to entry nodes, return a deduped list of discoverable enterprises. */
export async function discoverEnterprises(signal?: AbortSignal): Promise<DiscoveredEnterprise[]> {
  const batches = await Promise.all(
    DISCOVERY_NODES.map(async (node) => {
      try {
        const res = await fetch(`${node.baseUrl}/api/tenants?limit=200&depth=0`, {
          headers: { Accept: 'application/json' },
          signal,
        })
        if (!res.ok) return [] as DiscoveredEnterprise[]
        const data = await res.json().catch(() => ({}))
        const docs: any[] = data?.docs ?? []
        return docs
          .filter((t) => (t?.status ? t.status === 'active' : true))
          .map((t) => toEnterprise(t, node))
          .filter((e): e is DiscoveredEnterprise => Boolean(e))
      } catch {
        return [] as DiscoveredEnterprise[]
      }
    }),
  )
  const byUrl = new Map<string, DiscoveredEnterprise>()
  for (const e of batches.flat()) if (!byUrl.has(e.baseUrl)) byUrl.set(e.baseUrl, e)
  return [...byUrl.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Client-side filter for the search box. */
export function filterEnterprises(list: DiscoveredEnterprise[], q: string): DiscoveredEnterprise[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return list
  return list.filter(
    (e) =>
      e.name.toLowerCase().includes(needle) ||
      e.baseUrl.toLowerCase().includes(needle) ||
      (e.tagline ?? '').toLowerCase().includes(needle),
  )
}
